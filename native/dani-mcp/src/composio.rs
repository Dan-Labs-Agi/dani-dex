//! Composio, the one real connector: owner-side account linking, and the broker's send and
//! read-back as single pinned tool calls. No retries here: when an answer is unclear the broker
//! marks the send UNKNOWN for the owner, it never tries again on its own.

use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

use base64::Engine;
use serde_json::{json, Value};

const BASE: &str = "https://backend.composio.dev";
/// The Composio tools the broker can call. Each one's arguments are built in code (a fixed
/// mapping), so the names live here; the version each runs at lives in the lockfile.
pub const SLUGS: [&str; 12] = [
    "GMAIL_FETCH_EMAILS",
    "SLACK_SEARCH_MESSAGES",
    "GITHUB_SEARCH_ISSUES_AND_PULL_REQUESTS",
    "GMAIL_SEND_EMAIL",
    "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID",
    "SLACK_SEND_MESSAGE",
    "SLACK_FETCH_CONVERSATION_HISTORY",
    "GITHUB_CREATE_AN_ISSUE",
    "GITHUB_GET_AN_ISSUE",
    GITHUB_COMMENTS,
    "SLACK_RETRIEVE_CONVERSATION_INFORMATION",
    "SLACK_RETRIEVE_DETAILED_USER_INFORMATION",
];
/// Lists an issue's comments; takes the same arguments as GITHUB_GET_AN_ISSUE.
pub const GITHUB_COMMENTS: &str = "GITHUB_LIST_ISSUE_COMMENTS";
/// The lockfile, next to the key: {slug: version}. Every call runs at exactly its pinned version
/// (on v3.1 an omitted version means "latest", so a Composio release could otherwise change what
/// a call does under an approval). `dani-mcp tools-check` shows newer versions and schema changes.
pub const PINS_FILE: &str = "composio-tools.json";
pub const TOOLKITS: [&str; 3] = ["gmail", "slack", "github"];
/// Per call. A send is up to three calls (owner check, send, read-back): 60 s at worst, inside the
/// 70 s MCP timeout operator-run gives Hermes. Past it the broker still finishes and records the
/// outcome (UNKNOWN at worst). A read-back retry follows only a quick "not found" answer.
const TIMEOUT: Duration = Duration::from_secs(20);
/// Waits before asking again when a read-back finds nothing yet. Gmail answered 404 for a message
/// it had just accepted on 4 of 821 sends in run48; each was in the inbox minutes later.
pub const READ_BACK_WAITS: [Duration; 2] = [Duration::from_secs(3), Duration::from_secs(10)];

/// What a tool call did.
pub enum Exec {
    Ok(Value),
    /// Definitely not done: rejected before anything happened.
    Rejected(String),
    /// Might have happened: no answer, a timeout, a server error.
    Unknown(String),
}

pub struct Client {
    http: reqwest::Client,
    key: String,
    pins: HashMap<String, String>,
}

impl Client {
    /// The key is read from a file on each use; it is never passed through config or env.
    pub fn from_key_file(path: &Path) -> Result<Self, String> {
        let key = std::fs::read_to_string(path)
            .map_err(|e| format!("Composio key file {}: {e}", path.display()))?
            .trim()
            .to_string();
        if !key.starts_with("ak_") {
            return Err("the Composio key must be a project API key (ak_...)".into());
        }
        let pins_path = path.with_file_name(PINS_FILE);
        let pins = std::fs::read_to_string(&pins_path).map_err(|e| {
            format!(
                "{}: {e} (run `dani-mcp tools-check --write`)",
                pins_path.display()
            )
        })?;
        let pins =
            serde_json::from_str(&pins).map_err(|e| format!("{}: {e}", pins_path.display()))?;
        let http = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Self { http, key, pins })
    }

    pub fn pins(&self) -> &HashMap<String, String> {
        &self.pins
    }

    /// A tool's definition (version, input and output schema), at a version or the latest.
    pub async fn tool(&self, slug: &str, version: Option<&str>) -> Result<Value, String> {
        let v = version.map(|v| format!("?version={v}")).unwrap_or_default();
        self.get(&format!("/api/v3.1/tools/{slug}{v}")).await
    }

    fn redact(&self, s: &str) -> String {
        s.replace(&self.key, "<key>").chars().take(300).collect()
    }

    async fn request(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<&Value>,
    ) -> Result<(u16, Value), reqwest::Error> {
        let mut req = self
            .http
            .request(method, format!("{BASE}{path}"))
            .header("x-api-key", &self.key);
        if let Some(b) = body {
            req = req.json(b);
        }
        let resp = req.send().await?;
        let status = resp.status().as_u16();
        Ok((status, resp.json().await.unwrap_or(Value::Null)))
    }

    async fn get(&self, path: &str) -> Result<Value, String> {
        match self.request(reqwest::Method::GET, path, None).await {
            Ok((200, v)) => Ok(v),
            Ok((s, v)) => Err(format!("HTTP {s}: {}", self.redact(&v.to_string()))),
            Err(e) => Err(self.redact(&e.to_string())),
        }
    }

    /// One pinned tool call for one connected account.
    pub async fn execute(&self, slug: &str, user_id: &str, account_id: &str, args: Value) -> Exec {
        let Some(version) = self.pins.get(slug) else {
            return Exec::Rejected(format!("{slug} is not pinned in {PINS_FILE}"));
        };
        let body = json!({
            "user_id": user_id, "connected_account_id": account_id,
            "arguments": args, "version": version,
        });
        let path = format!("/api/v3.1/tools/execute/{slug}");
        let out = match self
            .request(reqwest::Method::POST, &path, Some(&body))
            .await
        {
            Err(e) if e.is_connect() || e.is_builder() => {
                Exec::Rejected(format!("could not reach Composio: {e}"))
            }
            Err(e) => Exec::Unknown(format!("no answer from Composio: {e}")),
            Ok((status, v)) => classify(status, v),
        };
        match out {
            Exec::Rejected(e) => Exec::Rejected(self.redact(&e)),
            Exec::Unknown(e) => Exec::Unknown(self.redact(&e)),
            ok => ok,
        }
    }

    /// What Slack calls a recipient id: "#general" for a channel, "@Ana" for a person or a direct
    /// message with them. None when Slack can't say; the id is then shown as it is.
    pub async fn slack_name(
        &self,
        user_id: &str,
        account_id: &str,
        recipient: &str,
    ) -> Option<String> {
        let mut person = recipient.to_string();
        if !recipient.starts_with(['U', 'W']) {
            let args = json!({ "channel": recipient });
            let Exec::Ok(v) = self
                .execute(
                    "SLACK_RETRIEVE_CONVERSATION_INFORMATION",
                    user_id,
                    account_id,
                    args,
                )
                .await
            else {
                return None;
            };
            let channel = slack_part(&v, "channel");
            if let Some(name) = channel["name"].as_str().filter(|n| !n.is_empty()) {
                return Some(format!("#{name}"));
            }
            person = channel["user"].as_str()?.to_string();
        }
        let args = json!({ "user": person });
        let Exec::Ok(v) = self
            .execute(
                "SLACK_RETRIEVE_DETAILED_USER_INFORMATION",
                user_id,
                account_id,
                args,
            )
            .await
        else {
            return None;
        };
        let user = slack_part(&v, "user");
        let names = [
            &user["profile"]["display_name"],
            &user["real_name"],
            &user["name"],
        ];
        let name = names
            .iter()
            .filter_map(|n| n.as_str())
            .find(|n| !n.is_empty())?;
        Some(format!("@{name}"))
    }

    /// The connected account as Composio has it: user_id, status, toolkit.slug.
    pub async fn account(&self, id: &str) -> Result<Value, String> {
        self.get(&format!("/api/v3/connected_accounts/{id}")).await
    }

    /// A Composio-hosted connect link for one more account of this user (several per toolkit
    /// are allowed). It expires in about 10 minutes. Returns (connected account id, link). No
    /// alias is sent: Composio keeps an alias reserved even after its link dies.
    pub async fn link(&self, auth_config: &str, user_id: &str) -> Result<(String, String), String> {
        let body = json!({
            "auth_config_id": auth_config, "user_id": user_id, "allow_multiple": true,
        });
        match self
            .request(
                reqwest::Method::POST,
                "/api/v3.1/connected_accounts/link",
                Some(&body),
            )
            .await
        {
            Ok((200 | 201, v)) => match (
                v["connected_account_id"].as_str(),
                v["redirect_url"].as_str(),
            ) {
                (Some(id), Some(url)) => Ok((id.into(), url.into())),
                _ => Err(format!(
                    "unexpected answer: {}",
                    self.redact(&v.to_string())
                )),
            },
            Ok((s, v)) => Err(format!("HTTP {s}: {}", self.redact(&v.to_string()))),
            Err(e) => Err(self.redact(&e.to_string())),
        }
    }
}

/// A Rejected that says nothing about the message: Composio unreachable, or a rate limit
/// (Composio's own or the service's). Still not sent; the broker doesn't count it as a strike.
pub fn unreachable(e: &str) -> bool {
    [
        "could not reach Composio",
        "Composio HTTP 429",
        "service HTTP 429",
    ]
    .iter()
    .any(|p| e.starts_with(p))
}

/// A read-back the service answered with "not found": the item may just not be readable yet.
pub fn not_found_yet(e: &str) -> bool {
    e.starts_with("service HTTP 404")
}

/// Runs a read-back, asking again after each wait while the service says the item isn't there yet.
pub fn read_back_with_retry(mut read: impl FnMut() -> Exec, waits: &[Duration]) -> Exec {
    let mut waits = waits.iter();
    loop {
        match read() {
            Exec::Rejected(e) if not_found_yet(&e) => match waits.next() {
                Some(w) => block(async { tokio::time::sleep(*w).await }),
                None => return Exec::Rejected(e),
            },
            done => return done,
        }
    }
}

/// Did a tool call act? Only a clear refusal counts as not sent; anything that might have
/// reached the service is Unknown.
/// Composio passes Slack's answer on either as it is or one level down, under "data".
fn slack_part<'a>(v: &'a Value, part: &str) -> &'a Value {
    if v[part].is_object() {
        &v[part]
    } else {
        &v["data"][part]
    }
}

fn classify(status: u16, v: Value) -> Exec {
    match status {
        500.. => Exec::Unknown(format!("Composio HTTP {status}")),
        400.. => Exec::Rejected(format!("Composio HTTP {status}: {v}")),
        _ if v["successful"] == json!(true) => Exec::Ok(v["data"].clone()),
        // A 2xx we can't read (no body, not JSON, no error given) may have acted.
        _ if v["successful"] != json!(false) || v["error"].is_null() => {
            Exec::Unknown(format!("unreadable answer: {v}"))
        }
        // The service's own status, when Composio passes it on: a 4xx is a definite no.
        _ if v["data"]["status_code"].is_u64() => {
            let code = v["data"]["status_code"].as_u64().unwrap_or(0);
            let err = format!("service HTTP {code}: {}", v["error"]);
            // 408 is the service timing out: it may have acted.
            if (400..500).contains(&code) && code != 408 {
                Exec::Rejected(err)
            } else {
                Exec::Unknown(err)
            }
        }
        _ => {
            let err = v["error"].to_string();
            // ponytail: word match on the error text; an upstream failure that might have
            // acted reads as UNKNOWN, anything else as a definite refusal.
            let lower = err.to_lowercase();
            let maybe_acted = [
                "timeout",
                "timed out",
                "temporar",
                "unavailable",
                // Slack: "possible some aspect of the operation succeeded".
                "fatal",
                "internal",
                "500",
                "502",
                "503",
                "504",
            ];
            if maybe_acted.iter().any(|w| lower.contains(w)) {
                Exec::Unknown(err)
            } else {
                Exec::Rejected(err)
            }
        }
    }
}

/// The status to use for a connected account as Composio returns it: NOT_OURS if it belongs to
/// another user, WRONG_TOOLKIT if it isn't the service we recorded, else Composio's own status.
/// Composio checks ownership on execute only when the project has 2FA on, so we always check.
pub fn account_status(a: &Value, user_id: &str, toolkit: &str) -> String {
    if a["user_id"] != json!(user_id) {
        "NOT_OURS".into()
    } else if a["toolkit"]["slug"] != json!(toolkit) {
        "WRONG_TOOLKIT".into()
    } else {
        a["status"].as_str().unwrap_or("UNKNOWN").into()
    }
}

/// Runs an async Composio call from the broker's synchronous code.
pub fn block<F: std::future::Future>(f: F) -> F::Output {
    match tokio::runtime::Handle::try_current() {
        Ok(h) => tokio::task::block_in_place(|| h.block_on(f)),
        Err(_) => tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("tokio runtime")
            .block_on(f),
    }
}

fn repo(recipient: &str) -> Result<(&str, &str), String> {
    match recipient.split_once('/') {
        Some((o, r)) if !o.is_empty() && !r.is_empty() && !r.contains('/') => Ok((o, r)),
        _ => Err(format!(
            "a GitHub recipient is owner/repo, not '{recipient}'"
        )),
    }
}

/// The exact Composio call for a send, built from a fixed list of fields: never cc, bcc, extra
/// recipients, another sender or attachments, whatever the model asked for.
pub fn send_call(
    toolkit: &str,
    recipient: &str,
    subject: &str,
    body: &str,
) -> Result<(&'static str, Value), String> {
    match toolkit {
        "gmail" => Ok((
            "GMAIL_SEND_EMAIL",
            json!({
                "recipient_email": recipient, "subject": subject, "body": body,
                "is_html": false, "include_signature": false,
            }),
        )),
        "slack" => Ok((
            "SLACK_SEND_MESSAGE",
            json!({
                "channel": recipient, "markdown_text": body, "unfurl_links": false, "unfurl_media": false,
            }),
        )),
        "github" => {
            let (owner, name) = repo(recipient)?;
            Ok((
                "GITHUB_CREATE_AN_ISSUE",
                json!({ "owner": owner, "repo": name, "title": subject, "body": body }),
            ))
        }
        t => Err(format!("no connector for '{t}'")),
    }
}

/// The shallowest value under `key` (answers come wrapped in different ways).
fn find<'a>(v: &'a Value, key: &str) -> Option<&'a Value> {
    let mut level = vec![v];
    while !level.is_empty() {
        let mut next = Vec::new();
        for v in level {
            match v {
                Value::Object(m) => {
                    if let Some(hit) = m.get(key) {
                        return Some(hit);
                    }
                    next.extend(m.values());
                }
                Value::Array(a) => next.extend(a.iter()),
                _ => {}
            }
        }
        level = next;
    }
    None
}

/// The service's id for what was just sent, from the send's answer. Read-back uses only this.
pub fn sent_id(toolkit: &str, data: &Value) -> Option<String> {
    match toolkit {
        // Composio reshapes some Gmail answers to messageId (seen on fetch); the raw API uses id.
        "gmail" => find(data, "messageId")
            .or_else(|| find(data, "id"))?
            .as_str()
            .map(str::to_string),
        "slack" => Some(format!(
            "{}/{}",
            find(data, "channel")?.as_str()?,
            find(data, "ts")?.as_str()?
        )),
        "github" => find(data, "number")?.as_i64().map(|n| n.to_string()),
        _ => None,
    }
}

/// Longest text one read hands the model (and stores as a snapshot).
pub const MAX_READ: usize = 3000;
pub const MAX_ITEMS: u32 = 10;

fn clip(s: &str, n: usize) -> String {
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    match s.char_indices().nth(n) {
        Some((i, _)) => format!("{}…", &s[..i]),
        None => s,
    }
}

fn text(v: &Value, key: &str) -> String {
    match find(v, key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Null) | None => String::new(),
        Some(other) => other.to_string(),
    }
}

/// The pinned search call for an account: the query goes into one fixed field, items are capped.
pub fn search_call(
    toolkit: &str,
    query: &str,
    limit: u32,
) -> Result<(&'static str, Value), String> {
    let limit = limit.clamp(1, MAX_ITEMS);
    if query.trim().is_empty() && toolkit != "gmail" {
        return Err(format!("searching {toolkit} needs a query"));
    }
    match toolkit {
        "gmail" => Ok((
            "GMAIL_FETCH_EMAILS",
            json!({
                "query": query, "max_results": limit, "include_payload": false, "verbose": false,
            }),
        )),
        "slack" => Ok((
            "SLACK_SEARCH_MESSAGES",
            json!({
                "query": query, "count": limit, "sort": "timestamp", "sort_dir": "desc",
            }),
        )),
        "github" => Ok((
            "GITHUB_SEARCH_ISSUES_AND_PULL_REQUESTS",
            json!({
                "q": query, "per_page": limit, "sort": "updated",
            }),
        )),
        t => Err(format!("no connector for '{t}'")),
    }
}

/// One line per search hit: the id to open it with, then who, what, when.
pub fn search_listing(toolkit: &str, data: &Value) -> Vec<String> {
    let items = |key: &str| {
        find(data, key)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    match toolkit {
        "gmail" => items("messages")
            .iter()
            .map(|m| {
                format!(
                    "{} | from {} | {} | {} | {}",
                    text(m, "messageId"),
                    text(m, "sender"),
                    clip(&text(m, "subject"), 120),
                    text(m, "messageTimestamp"),
                    clip(&text(&m["preview"], "body"), 160)
                )
            })
            .collect(),
        "slack" => items("matches")
            .iter()
            .map(|m| {
                format!(
                    "{}/{} | #{} | {} | {}",
                    text(&m["channel"], "id"),
                    text(m, "ts"),
                    text(&m["channel"], "name"),
                    text(m, "username"),
                    clip(&text(m, "text"), 200)
                )
            })
            .collect(),
        "github" => items("items")
            .iter()
            .map(|i| {
                let repo = text(i, "repository_url");
                let repo = repo.rsplit('/').take(2).collect::<Vec<_>>();
                format!(
                    "{}/{}#{} | {} | {} | by {} | updated {}",
                    repo.get(1).unwrap_or(&""),
                    repo.first().unwrap_or(&""),
                    text(i, "number"),
                    text(i, "state"),
                    clip(&text(i, "title"), 120),
                    text(&i["user"], "login"),
                    text(i, "updated_at")
                )
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// The pinned call that opens one item by the id a search listed.
pub fn open_call(toolkit: &str, id: &str) -> Result<(&'static str, Value), String> {
    match toolkit {
        "github" => {
            let (repo, n) = id
                .rsplit_once('#')
                .ok_or("a GitHub id is owner/repo#number")?;
            read_call("github", repo, n)
        }
        _ => read_call(toolkit, "", id),
    }
}

/// The readable text of one opened item, capped.
pub fn item_text(toolkit: &str, data: &Value) -> String {
    let t = match toolkit {
        "gmail" => format!(
            "From: {}\nTo: {}\nSubject: {}\nDate: {}\n\n{}",
            text(data, "sender"),
            text(data, "to"),
            text(data, "subject"),
            text(data, "messageTimestamp"),
            text(data, "messageText")
        ),
        "slack" => {
            let m = find(data, "messages")
                .and_then(|m| m.get(0))
                .cloned()
                .unwrap_or(Value::Null);
            format!(
                "From: {}\nAt: {}\n\n{}",
                text(&m, "user"),
                text(&m, "ts"),
                text(&m, "text")
            )
        }
        // {"issue": GET_AN_ISSUE answer, "comment_list": LIST_ISSUE_COMMENTS answer or {"error"}}.
        // ponytail: comments come oldest first and the whole text is cut at MAX_READ, so on a long
        // thread the newest can be cut; fetch the last page if that starts to matter.
        "github" => {
            let issue = &data["issue"];
            let mut t = format!(
                "Issue: {}\nState: {}\nBy: {}\nTitle: {}\nComments: {}\n\n{}",
                text(issue, "html_url"),
                text(issue, "state"),
                text(&issue["user"], "login"),
                text(issue, "title"),
                text(issue, "comments"),
                text(issue, "body")
            );
            match find(&data["comment_list"], "comments") {
                Some(Value::Array(cs)) => {
                    for c in cs {
                        t += &format!(
                            "\n\n--- comment by {} at {}:\n{}",
                            text(&c["user"], "login"),
                            text(c, "created_at"),
                            text(c, "body")
                        );
                    }
                }
                _ => {
                    let e = text(&data["comment_list"], "error");
                    t += &format!("\n\n(comments could not be loaded: {e})");
                }
            }
            t
        }
        _ => String::new(),
    };
    match t.char_indices().nth(MAX_READ) {
        Some((i, _)) => format!("{}…", &t[..i]),
        None => t,
    }
}

/// The Composio call that reads a sent item back by its id.
pub fn read_call(
    toolkit: &str,
    recipient: &str,
    id: &str,
) -> Result<(&'static str, Value), String> {
    match toolkit {
        "gmail" => Ok((
            "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID",
            json!({ "message_id": id, "format": "full" }),
        )),
        "slack" => {
            let (channel, ts) = id.split_once('/').ok_or("bad Slack id")?;
            Ok((
                "SLACK_FETCH_CONVERSATION_HISTORY",
                json!({
                    "channel": channel, "oldest": ts, "latest": ts, "inclusive": true, "limit": 1,
                }),
            ))
        }
        "github" => {
            let (owner, name) = repo(recipient)?;
            let n: i64 = id.parse().map_err(|_| "bad issue number")?;
            Ok((
                "GITHUB_GET_AN_ISSUE",
                json!({ "owner": owner, "repo": name, "issue_number": n }),
            ))
        }
        t => Err(format!("no connector for '{t}'")),
    }
}

/// Everything readable in an answer, with base64url body parts decoded (Gmail sends them encoded).
pub fn haystack(v: &Value) -> String {
    let mut out = v.to_string();
    let mut stack = vec![v];
    while let Some(v) = stack.pop() {
        match v {
            Value::Object(m) => {
                if let Some(Value::String(d)) = m.get("data") {
                    let engine = base64::engine::general_purpose::URL_SAFE_NO_PAD;
                    if let Ok(bytes) = engine.decode(d.trim_end_matches('=')) {
                        out.push('\n');
                        out.push_str(&String::from_utf8_lossy(&bytes));
                    }
                }
                stack.extend(m.values());
            }
            Value::Array(a) => stack.extend(a.iter()),
            _ => {}
        }
    }
    out
}

/// Does the read-back show what was sent? The ref marker is unique per send.
pub fn read_back_matches(toolkit: &str, recipient: &str, marker: &str, data: &Value) -> bool {
    let h = haystack(data);
    h.contains(marker)
        && (toolkit == "slack" || h.to_lowercase().contains(&recipient.to_lowercase()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_read_back_that_finds_nothing_yet_is_asked_again() {
        let no = || Exec::Rejected("service HTTP 404: not found".into());
        let waits = [Duration::ZERO; 2];
        // Found on the third try.
        let mut n = 0;
        let out = read_back_with_retry(
            || {
                n += 1;
                if n < 3 {
                    no()
                } else {
                    Exec::Ok(json!({}))
                }
            },
            &waits,
        );
        assert!(matches!(out, Exec::Ok(_)) && n == 3);
        // Never found: gives up after the waits run out.
        let mut n = 0;
        let out = read_back_with_retry(
            || {
                n += 1;
                no()
            },
            &waits,
        );
        assert!(matches!(out, Exec::Rejected(e) if not_found_yet(&e)) && n == 3);
        // Any other answer is final at once.
        for other in [
            Exec::Rejected("service HTTP 403: no".into()),
            Exec::Unknown("Composio HTTP 502".into()),
        ] {
            let mut first = Some(other);
            let mut n = 0;
            let out = read_back_with_retry(
                || {
                    n += 1;
                    first.take().unwrap_or_else(no)
                },
                &waits,
            );
            assert!(!matches!(out, Exec::Ok(_)) && n == 1);
        }
        assert!(!not_found_yet("Composio HTTP 404: no such tool"));
    }

    #[test]
    fn versions_come_from_the_lockfile_next_to_the_key() {
        let dir = tempfile::tempdir().unwrap();
        let key = dir.path().join("composio.key");
        std::fs::write(&key, "ak_test").unwrap();
        let err = Client::from_key_file(&key).err().unwrap();
        assert!(err.contains("tools-check"), "no lockfile, no client: {err}");
        std::fs::write(
            dir.path().join(PINS_FILE),
            r#"{"GMAIL_SEND_EMAIL": "20261208_00"}"#,
        )
        .unwrap();
        let c = Client::from_key_file(&key).unwrap();
        assert_eq!(c.pins()["GMAIL_SEND_EMAIL"], "20261208_00");
        let unpinned = block(c.execute("SLACK_SEND_MESSAGE", "u", "ca_x", json!({})));
        assert!(matches!(unpinned, Exec::Rejected(e) if e.contains("not pinned")));
    }

    #[test]
    fn reads_are_pinned_capped_and_listed_with_openable_ids() {
        let (slug, a) = search_call("gmail", "is:unread", 500).unwrap();
        assert_eq!(
            (slug, a["max_results"].clone()),
            ("GMAIL_FETCH_EMAILS", json!(MAX_ITEMS))
        );
        assert!(search_call("slack", " ", 3).is_err());
        for t in TOOLKITS {
            let (slug, _) = search_call(t, "x", 1).unwrap();
            assert!(SLUGS.contains(&slug), "{slug} must be pinned");
        }
        // Shapes seen live, 2026-12-15.
        let gmail = json!({"messages": [{"messageId": "m1", "sender": "a@x.com", "subject": "Hi",
            "messageTimestamp": "t", "preview": {"body": "hello\nthere"}}]});
        assert_eq!(
            search_listing("gmail", &gmail),
            ["m1 | from a@x.com | Hi | t | hello there"]
        );
        let slack = json!({"messages": {"matches": [{"channel": {"id": "D1", "name": "x"},
            "ts": "1.2", "username": "u", "text": "yo"}]}});
        assert_eq!(search_listing("slack", &slack), ["D1/1.2 | #x | u | yo"]);
        let gh = json!({"items": [{"repository_url": "https://api.github.com/repos/o/r",
            "number": 7, "state": "open", "title": "T", "user": {"login": "me"}, "updated_at": "d"}]});
        let line = &search_listing("github", &gh)[0];
        assert_eq!(line, "o/r#7 | open | T | by me | updated d");
        let (slug, a) = open_call("github", "o/r#7").unwrap();
        assert_eq!(
            (slug, a["issue_number"].clone(), a["repo"].clone()),
            ("GITHUB_GET_AN_ISSUE", json!(7), json!("r"))
        );
        assert!(SLUGS.contains(&GITHUB_COMMENTS));
        let issue = json!({"issue": {"html_url": "u", "state": "open", "user": {"login": "me"},
            "title": "T", "comments": 1, "body": "b"},
            "comment_list": {"comments": [{"user": {"login": "x"}, "created_at": "d", "body": "hi"}]}});
        let t = item_text("github", &issue);
        assert!(
            t.contains("Comments: 1") && t.ends_with("--- comment by x at d:\nhi"),
            "{t}"
        );
        let failed = json!({"issue": {"comments": 2}, "comment_list": {"error": "boom"}});
        assert!(item_text("github", &failed).contains("Comments: 2"));
        assert!(item_text("github", &failed).contains("comments could not be loaded: boom"));
        let long = json!({"messageText": "x".repeat(MAX_READ * 2)});
        assert!(item_text("gmail", &long).chars().count() <= MAX_READ + 1);
    }

    #[test]
    fn sends_carry_only_the_fixed_fields() {
        let (slug, a) = send_call("gmail", "me@x.com", "Hi", "body").unwrap();
        assert_eq!(slug, "GMAIL_SEND_EMAIL");
        let keys: Vec<&String> = a.as_object().unwrap().keys().collect();
        assert_eq!(
            keys,
            [
                "body",
                "include_signature",
                "is_html",
                "recipient_email",
                "subject"
            ]
        );
        assert!(send_call("github", "just-a-name", "t", "b").is_err());
        assert!(send_call("github", "o/r/x", "t", "b").is_err());
        assert!(send_call("teams", "x", "t", "b").is_err());
        for (slug, _) in [
            send_call("slack", "C1", "", "b").unwrap(),
            send_call("github", "o/r", "t", "b").unwrap(),
        ] {
            assert!(SLUGS.contains(&slug), "{slug} must be pinned");
        }
    }

    #[test]
    fn only_a_clear_refusal_counts_as_not_sent() {
        let not_sent = |e: &Exec| matches!(e, Exec::Rejected(_));
        let maybe = |e: &Exec| matches!(e, Exec::Unknown(_));
        assert!(maybe(&classify(502, Value::Null)));
        assert!(not_sent(&classify(401, json!({"error": "bad key"}))));
        let fail = |msg: &str| classify(200, json!({"successful": false, "error": msg}));
        assert!(maybe(&fail("Upstream request timed out")));
        assert!(maybe(&fail("Slack returned 503")));
        assert!(not_sent(&fail("channel_not_found")));
        assert!(
            maybe(&classify(200, Value::Null)),
            "an unreadable 200 may have sent"
        );
        // Shape seen live (GitHub 404 through Composio, 2026-12-15).
        let live = |code: u64| {
            classify(
                200,
                json!({"successful": false, "data": {"status_code": code,
                "http_error": "Client Error"}, "error": "{\"message\":\"Not Found\"}"}),
            )
        };
        assert!(not_sent(&live(404)));
        assert!(maybe(&live(408)));
        assert!(maybe(&fail("fatal_error")));
        assert!(maybe(&live(502)));
        assert!(maybe(&classify(200, json!({}))));
        assert!(maybe(&classify(200, json!({"successful": false}))));
        let ok = classify(200, json!({"successful": true, "data": {"ts": "1.2"}}));
        assert!(matches!(ok, Exec::Ok(d) if d["ts"] == "1.2"));
    }

    #[test]
    fn only_this_customers_account_of_the_right_service_is_usable() {
        let a =
            json!({"user_id": "dani-op-owner", "status": "ACTIVE", "toolkit": {"slug": "gmail"}});
        assert_eq!(account_status(&a, "dani-op-owner", "gmail"), "ACTIVE");
        assert_eq!(account_status(&a, "dani-op-other", "gmail"), "NOT_OURS");
        assert_eq!(
            account_status(&a, "dani-op-owner", "slack"),
            "WRONG_TOOLKIT"
        );
    }

    #[test]
    fn ids_come_from_the_shallowest_match() {
        let gmail = json!({"response_data": {"id": "m1", "labelIds": [{"id": "deeper"}]}});
        assert_eq!(sent_id("gmail", &gmail).as_deref(), Some("m1"));
        let reshaped = json!({"messageId": "m2", "payload": {"parts": [{"id": "x"}]}});
        assert_eq!(sent_id("gmail", &reshaped).as_deref(), Some("m2"));
        let slack = json!({"ok": true, "channel": "D1", "ts": "1.2", "message": {"ts": "9.9"}});
        assert_eq!(sent_id("slack", &slack).as_deref(), Some("D1/1.2"));
        assert_eq!(
            sent_id("github", &json!({"number": 7})).as_deref(),
            Some("7")
        );
        assert_eq!(sent_id("github", &json!({"ok": true})), None);
    }

    #[test]
    fn read_back_sees_marker_in_encoded_gmail_bodies() {
        let encoded =
            base64::engine::general_purpose::URL_SAFE_NO_PAD.encode("hello dani-ref-abc123");
        let msg = json!({"payload": {"headers": [{"name": "To", "value": "Me@X.com"}],
                                     "parts": [{"body": {"data": encoded}}]}});
        assert!(read_back_matches(
            "gmail",
            "me@x.com",
            "dani-ref-abc123",
            &msg
        ));
        assert!(!read_back_matches(
            "gmail",
            "other@x.com",
            "dani-ref-abc123",
            &msg
        ));
        assert!(!read_back_matches(
            "gmail",
            "me@x.com",
            "dani-ref-zzz",
            &msg
        ));
    }
}
