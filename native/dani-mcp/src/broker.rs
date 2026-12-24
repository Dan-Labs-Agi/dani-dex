//! Effect broker. Every action the agent takes goes through here:
//! validate → breaker → account and recipient allowed → goal open → recount from source →
//! approval (owner, or a standing rule) bound to the exact args, account included → claim the
//! goal's one effect → send through the account's connector → read it back by the id the service
//! returned → receipt. An unclear answer is UNKNOWN for the owner, never sent again blind.
//!
//! The agent never executes anything itself and nothing it writes in prose counts as "done":
//! only a verified receipt does. The owner's `approve` executes the action itself.

use std::fs::{File, OpenOptions, TryLockError};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::composio;

#[path = "apps.rs"]
pub mod apps;

const SCHEMA_VERSION: i64 = 3;
/// How long the owner has to answer a pending approval.
const PENDING_TTL_SECS: i64 = 2 * 60 * 60;
const DAY: i64 = 24 * 60 * 60;
const MAX_RECIPIENT: usize = 200;
const MAX_BODY: usize = 4000;
const MAX_SUBJECT: usize = 300;
const MAX_NOTIFY: usize = 1000;
/// Breaker: this many strikes in a row (owner denials, loops), or this many in total, stop a task.
/// The question a refused message leaves with the owner. The app shows its own words for it.
const OWNER_DECLINED: &str = "You did not want this message sent. What should change?";
const BREAKER_IN_A_ROW: i64 = 3;
const BREAKER_TOTAL: i64 = 20;
/// Sends that auto and bypass mode may make in a day before they ask again.
const MODE_SENDS_PER_DAY: i64 = 50;
/// How long a read of the owner's mail makes auto mode ask before it sends anywhere else.
const MAIL_READ_SECS: i64 = 30 * 60;
/// Identical calls (same tool, same args) allowed in one run before each further one is a strike.
const LOOP_LIMIT: i64 = 3;
/// Notifications the agent may push to the owner per task per day; the rest go to the digest.
const NOTIFY_PER_DAY: i64 = 3;
/// Standing rules last at most this long, and only these tools can have one.
const RULE_MAX_DAYS: i64 = 14;
const RULE_TOOLS: [&str; 1] = [SEND];
const SEND: &str = "send_message";

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
-- Step-1 stand-in for a real source system (mail, CRM...). The broker recounts from here,
-- never from the agent's own notes.
CREATE TABLE IF NOT EXISTS source_note (
  id   TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  rev  INTEGER NOT NULL
);
-- What each task has actually read. A send must name the current revision AND the task must
-- have read it, so the model cannot pass the recount by guessing a rev number.
CREATE TABLE IF NOT EXISTS note_read (
  task_id TEXT NOT NULL,
  note_id TEXT NOT NULL,
  rev     INTEGER NOT NULL,
  read_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (task_id, note_id)
);
-- Stand-in for an external system that accepts sends. Like most real ones it has NO idempotency
-- key: every insert is a new message. effect_id is only a reference the broker can search by.
CREATE TABLE IF NOT EXISTS outbox (
  id        INTEGER PRIMARY KEY,
  effect_id TEXT NOT NULL,
  recipient TEXT NOT NULL,
  body      TEXT NOT NULL,
  sent_at   INTEGER NOT NULL
);
-- The unit of work. A goal gets at most one effect, ever; its receipt marks it done.
-- 'closed' = the owner closed it (for example, someone else already answered).
CREATE TABLE IF NOT EXISTS goal (
  id         INTEGER PRIMARY KEY,
  task_id    TEXT NOT NULL,
  text       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'closed')),
  evidence   TEXT,
  created_at INTEGER NOT NULL
);
-- Standing permission from the owner: a tool, exact recipients, a daily count, an expiry.
CREATE TABLE IF NOT EXISTS rule (
  id            INTEGER PRIMARY KEY,
  task_id       TEXT NOT NULL,
  tool          TEXT NOT NULL,
  account       TEXT NOT NULL,
  recipients    TEXT NOT NULL,
  per_day       INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  revoked_at    INTEGER,
  revoke_reason TEXT
);
CREATE TABLE IF NOT EXISTS approval (
  id         INTEGER PRIMARY KEY,
  task_id    TEXT NOT NULL,
  goal_id    INTEGER NOT NULL REFERENCES goal (id),
  tool       TEXT NOT NULL,
  args_hash  TEXT NOT NULL,
  args       TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'stale')),
  rule_id    INTEGER REFERENCES rule (id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  decided_at INTEGER,
  why        TEXT
);
-- The one send a goal gets. external_id is the service's own id for what was sent; read-back
-- uses only that, never a search. 'failed' = the service definitely refused it (goal free again).
CREATE TABLE IF NOT EXISTS effect (
  effect_id   TEXT PRIMARY KEY,
  task_id     TEXT NOT NULL,
  goal_id     INTEGER NOT NULL REFERENCES goal (id),
  tool        TEXT NOT NULL,
  args        TEXT NOT NULL,
  approval_id INTEGER NOT NULL REFERENCES approval (id),
  account_id  TEXT NOT NULL,
  external_id TEXT,
  state       TEXT NOT NULL CHECK (state IN ('dispatched', 'verified', 'unknown', 'failed')),
  receipt     TEXT,
  why         TEXT,
  updated_at  INTEGER NOT NULL
);
-- Who this broker DB belongs to ('customer'). Its Composio user id is dani-op-<customer>.
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- The customer's connected accounts, any number per service. The model names one by alias;
-- approvals bind its id. allow_to = the only recipients this account may ever send to.
CREATE TABLE IF NOT EXISTS account (
  alias      TEXT PRIMARY KEY,
  id         TEXT NOT NULL UNIQUE,
  toolkit    TEXT NOT NULL CHECK (toolkit IN ('gmail', 'slack', 'github', 'fake')),
  status     TEXT NOT NULL,
  allow_to   TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
-- What the service calls a recipient id (Slack: C123 -> #general). For showing and choosing only:
-- approvals and the allowed list always use the id.
CREATE TABLE IF NOT EXISTS recipient_name (
  account_id TEXT NOT NULL,
  recipient  TEXT NOT NULL,
  name       TEXT NOT NULL,
  PRIMARY KEY (account_id, recipient)
);
CREATE TABLE IF NOT EXISTS breaker (
  task_id    TEXT PRIMARY KEY,
  in_a_row   INTEGER NOT NULL DEFAULT 0,
  total      INTEGER NOT NULL DEFAULT 0,
  tripped_at INTEGER,
  reason     TEXT
);
CREATE TABLE IF NOT EXISTS call_count (
  task_id   TEXT NOT NULL,
  run_id    TEXT NOT NULL,
  call_hash TEXT NOT NULL,
  n         INTEGER NOT NULL,
  PRIMARY KEY (task_id, run_id, call_hash)
);
-- The owner's local inbox. 'notify' = the agent asked for attention; 'digest' = over its daily
-- budget, read whenever; 'system' = the broker itself (breaker trips, unconfirmed sends).
CREATE TABLE IF NOT EXISTS notification (
  id         INTEGER PRIMARY KEY,
  task_id    TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('notify', 'digest', 'system')),
  text       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  seen       INTEGER NOT NULL DEFAULT 0,
  -- A notification about a goal parks it until the owner replies; the reply goes into the brief.
  goal_id    INTEGER REFERENCES goal (id),
  reply      TEXT,
  replied_at INTEGER
);
"#;

#[derive(Debug, Clone, Deserialize, Serialize, schemars::JsonSchema)]
pub struct SendArgs {
    /// Which of the owner's accounts sends it: an alias listed in your brief.
    pub account: String,
    /// Who receives it: an email address (Gmail), a channel or user id (Slack), or owner/repo for
    /// a GitHub issue. It must be on that account's allowed recipients in your brief.
    pub recipient: String,
    /// Email subject or GitHub issue title. Not used for Slack.
    #[serde(default)]
    pub subject: String,
    /// The message text.
    pub body: String,
    /// The note this message is based on (from read_note).
    pub note_id: String,
    /// The note revision read_note returned. If the note changed since, the send is refused.
    pub note_rev: i64,
    /// The open goal this send completes (from your brief). A goal gets one send, ever.
    pub goal_id: i64,
    /// Set by the broker to the exact account the alias names; whatever is sent here is replaced.
    #[serde(default)]
    #[schemars(skip)]
    pub account_id: String,
    /// Set true when the owner's words for this goal ask you to check with them before it goes
    /// out, in any language ("ask me first", "show me the draft"). It then waits for them.
    #[serde(default, skip_serializing)]
    pub ask_owner: bool,
}

/// How much Autopilot asks. Only the owner sets it (`dani-mcp mode`); no agent tool can. In every
/// mode a send still goes only to the account's allowed recipients, once, within the caps.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    /// Read only: nothing is proposed or sent.
    Plan,
    /// Every send waits for the owner.
    Manual,
    /// A send goes out if the owner approved this account and recipient before; else it waits.
    Auto,
    /// No send waits.
    Bypass,
}

impl Mode {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "plan" => Some(Self::Plan),
            "manual" | "ask" => Some(Self::Manual),
            "auto" => Some(Self::Auto),
            "bypass" => Some(Self::Bypass),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Plan => "plan",
            Self::Manual => "manual",
            Self::Auto => "auto",
            Self::Bypass => "bypass",
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Outcome {
    Sent {
        effect_id: String,
        receipt: Value,
        duplicate: bool,
    },
    PendingApproval {
        approval_id: i64,
        message: String,
    },
    Denied {
        approval_id: i64,
        message: String,
    },
    /// The owner is in plan mode: nothing was proposed or sent.
    PlanOnly {
        message: String,
    },
    /// Deliberately carries no current revision: the only way to get one is read_note.
    Stale {
        note_id: String,
        message: String,
    },
    GoalNotOpen {
        goal_id: i64,
        goal_status: String,
        message: String,
    },
    GoalBusy {
        approval_id: i64,
        message: String,
    },
    Stopped {
        reason: String,
        message: String,
    },
    InProgress {
        message: String,
    },
    /// The owner has the agent's answer and the goal is done.
    Finished {
        goal_id: i64,
        message: String,
    },
    Notified {
        notification_id: i64,
        kind: String,
        message: String,
    },
    /// The service definitely refused it: nothing went out and the goal is open again.
    Failed {
        goal_id: i64,
        message: String,
    },
}

#[derive(Debug, PartialEq)]
pub enum BrokerError {
    Invalid(String),
    /// The send may have happened but could not be confirmed. The effect is marked UNKNOWN.
    Unverified(String),
    /// The breaker has stopped this task.
    Stopped(String),
    /// Another process holds the execution lock.
    Busy,
    Db(String),
}

impl std::fmt::Display for BrokerError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Invalid(m) => write!(f, "invalid: {m}"),
            Self::Unverified(m) => write!(f, "unverified: {m}"),
            Self::Stopped(m) => write!(f, "stopped: {m}"),
            Self::Busy => write!(f, "busy: another send is in progress; try again"),
            Self::Db(m) => write!(f, "db: {m}"),
        }
    }
}

impl From<rusqlite::Error> for BrokerError {
    fn from(e: rusqlite::Error) -> Self {
        Self::Db(e.to_string())
    }
}

impl From<std::io::Error> for BrokerError {
    fn from(e: std::io::Error) -> Self {
        Self::Db(e.to_string())
    }
}

#[derive(Debug, Serialize)]
pub struct Note {
    pub id: String,
    pub body: String,
    pub rev: i64,
}

#[derive(Debug, Serialize)]
pub struct ApprovalView {
    pub id: i64,
    pub task_id: String,
    pub goal_id: i64,
    pub tool: String,
    pub args: Value,
    pub status: String,
    pub expires_at: i64,
}

/// What the owner's approve/deny did.
#[derive(Debug, Serialize)]
pub struct Decision {
    pub approval: ApprovalView,
    pub result: String,
    pub receipt: Option<Value>,
    pub note_now: Option<Note>,
    pub breaker_tripped: bool,
}

#[derive(Debug, Serialize)]
pub struct GoalView {
    pub id: i64,
    pub text: String,
    /// Pending approval the goal is waiting on, if any.
    pub waiting_on: Option<i64>,
    /// Notification about this goal the owner hasn't replied to yet, if any.
    pub waiting_on_reply: Option<i64>,
    /// The owner's latest reply about this goal.
    pub owner_said: Option<String>,
    /// The most recent proposal for this goal that did not go out, and why.
    pub last_refused: Option<String>,
    /// A send for this goal that may or may not have gone out, waiting for the owner to check.
    pub unresolved: Option<String>,
    /// What this goal already did in the owner's apps, in earlier runs too.
    pub done: Vec<String>,
    /// What an earlier run saved for this one.
    pub progress: Option<String>,
    /// Until when the goal rests, if it does.
    pub rests_until: Option<i64>,
}

/// Everything a run needs to know, built by the broker before the model is started.
#[derive(Debug, Serialize)]
pub struct Brief {
    pub task_id: String,
    pub stopped: Option<String>,
    pub open_goals: Vec<GoalView>,
    /// Open goals not waiting on the owner. Empty = nothing for the model to do.
    pub actionable: Vec<i64>,
    /// Connected accounts the model can send from, with their allowed recipients.
    pub accounts: Vec<Value>,
    pub mode: Mode,
}

pub struct Broker {
    // ponytail: one connection behind one mutex, plus one file lock around anything that can
    // execute. Fine for one owner on one machine; Postgres + row locks at the hosted step.
    conn: Mutex<Connection>,
    lock_path: PathBuf,
    /// File holding the Composio project key; read on each real send, never passed via env.
    composio_key: Option<PathBuf>,
    /// The owner's connected apps, reached through the desktop app.
    apps: Option<apps::AppCall>,
    /// The last goal that read an app in this run, and when.
    last_read: Mutex<(i64, i64)>,
}

/// One connected account, as the broker resolved it for a send.
pub struct Account {
    pub alias: String,
    pub id: String,
    pub toolkit: String,
}

enum Delivery {
    /// The service accepted it; this id reads it back.
    Sent(String),
    /// Definitely not sent: the service refused this message.
    Refused(String),
    /// Definitely not sent, and not because of the message: Composio, the network or the account
    /// check was unreachable or rate-limited. Not a breaker strike: an outage of a minute would
    /// otherwise stop an unattended task for good. The agent may try again in a later run.
    Unreachable(String),
    /// May or may not have gone out.
    Unknown(String),
}

pub fn composio_user(customer: &str) -> String {
    format!("dani-op-{customer}")
}

/// The unique, searchable tag every outgoing message carries.
fn marker(effect_id: &str) -> String {
    format!("dani-ref-{}", &effect_id[..12])
}

/// What actually goes out: the approved text, then an AI disclosure carrying the ref marker.
fn outgoing_body(body: &str, effect_id: &str) -> String {
    format!(
        "{body}\n\n--\nSent by DANI, an AI assistant, on the owner's behalf. {}",
        marker(effect_id)
    )
}

fn valid_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 40
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// JSON with object keys sorted at every level, so the same args always hash the same,
/// whatever order the model wrote them in.
pub fn canonical_json(v: &Value) -> String {
    fn sort(v: &Value) -> Value {
        match v {
            Value::Object(m) => {
                let mut keys: Vec<&String> = m.keys().collect();
                keys.sort();
                let mut out = serde_json::Map::new();
                for k in keys {
                    out.insert(k.clone(), sort(&m[k]));
                }
                Value::Object(out)
            }
            Value::Array(a) => Value::Array(a.iter().map(sort).collect()),
            other => other.clone(),
        }
    }
    sort(v).to_string()
}

fn sha256_hex(parts: &[&str]) -> String {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p.as_bytes());
        h.update([0u8]);
    }
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

fn norm(recipient: &str) -> String {
    recipient.trim().to_lowercase()
}

impl Broker {
    /// Opens (creating if needed) the broker DB. New files are readable by the owner only.
    pub fn open(path: &Path) -> Result<Self, BrokerError> {
        let fresh = !path.exists();
        let conn = Connection::open(path)?;
        #[cfg(unix)]
        if fresh {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
        }
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        let tables: i64 = conn.query_row(
            "SELECT count(*) FROM sqlite_master WHERE type = 'table'",
            [],
            |r| r.get(0),
        )?;
        if tables > 0 && version != SCHEMA_VERSION {
            return Err(BrokerError::Db(format!(
                "{} is broker schema v{version}; this build needs v{SCHEMA_VERSION}. Start a fresh DB.",
                path.display()
            )));
        }
        conn.execute_batch(SCHEMA)?;
        let dated: bool = conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM pragma_table_info('note_read') WHERE name = 'read_at')",
            [],
            |r| r.get(0),
        )?;
        if !dated {
            conn.execute_batch(
                "ALTER TABLE note_read ADD COLUMN read_at INTEGER NOT NULL DEFAULT 0",
            )?;
        }
        conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
        let mut lock_path = path.as_os_str().to_owned();
        lock_path.push(".lock");
        Ok(Self {
            conn: Mutex::new(conn),
            lock_path: lock_path.into(),
            composio_key: None,
            apps: None,
            last_read: Mutex::new((0, 0)),
        })
    }

    pub fn with_composio_key(mut self, path: PathBuf) -> Self {
        self.composio_key = Some(path);
        self
    }

    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// The execution lock, shared by the MCP server and the owner CLI. Held for a whole send or
    /// decision, so a `dispatched` effect seen while holding it can only mean a crashed holder
    /// (the OS drops the lock when a process dies), never a send still in progress.
    fn exec_lock(&self) -> Result<Option<File>, BrokerError> {
        let mut opts = OpenOptions::new();
        opts.create(true).truncate(false).write(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
        let f = opts.open(&self.lock_path)?;
        // ponytail: polls up to 3s with a blocking sleep on the caller's thread; fine at one
        // owner's scale.
        for _ in 0..30 {
            match f.try_lock() {
                Ok(()) => return Ok(Some(f)),
                Err(TryLockError::WouldBlock) => {
                    std::thread::sleep(std::time::Duration::from_millis(100))
                }
                Err(TryLockError::Error(e)) => return Err(e.into()),
            }
        }
        Ok(None)
    }

    /// Reads a note for a task and records which revision that task has now seen.
    pub fn read_note(&self, task_id: &str, id: &str) -> Result<Note, BrokerError> {
        let conn = self.conn();
        let note = current_note(&conn, id)?;
        conn.execute(
            "INSERT INTO note_read (task_id, note_id, rev, read_at) VALUES (?1, ?2, ?3, unixepoch())
             ON CONFLICT (task_id, note_id) DO UPDATE SET rev = excluded.rev, read_at = excluded.read_at",
            params![task_id, note.id, note.rev],
        )?;
        Ok(note)
    }

    /// Writes a note in the stand-in source system, bumping its revision (owner CLI and tests).
    pub fn set_note(&self, id: &str, body: &str) -> Result<i64, BrokerError> {
        let conn = self.conn();
        conn.execute(
            "INSERT INTO source_note (id, body, rev) VALUES (?1, ?2, 1)
             ON CONFLICT (id) DO UPDATE SET body = excluded.body, rev = rev + 1",
            params![id, body],
        )?;
        Ok(current_note(&conn, id)?.rev)
    }

    /// The owner's own notes (not snapshots of account reads): id, rev and how each starts.
    pub fn list_notes(&self) -> Result<Vec<Value>, BrokerError> {
        let conn = self.conn();
        let mut stmt = conn.prepare(
            "SELECT id, rev, substr(body, 1, 100) FROM source_note
             WHERE id NOT LIKE '%:%' AND id NOT LIKE '%?%' ORDER BY id",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(
                json!({"id": r.get::<_, String>(0)?, "rev": r.get::<_, i64>(1)?,
                      "starts": r.get::<_, String>(2)?}),
            )
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Search one of the owner's accounts. The listing is stored as a note (`alias?query`) so a
    /// send can cite it, and goes stale when a later search of the same query differs.
    pub fn search_account(
        &self,
        task_id: &str,
        alias: &str,
        query: &str,
        limit: u32,
    ) -> Result<Note, BrokerError> {
        if query.len() > 200 {
            return Err(BrokerError::Invalid(
                "query must be at most 200 characters".into(),
            ));
        }
        let account = self.readable(alias)?;
        let lines = if account.toolkit == "fake" {
            let conn = self.conn();
            let mut stmt = conn.prepare(
                "SELECT id, recipient, body FROM outbox WHERE body LIKE '%' || ?1 || '%'
                 ORDER BY id DESC LIMIT ?2",
            )?;
            let rows =
                stmt.query_map(params![query, limit.clamp(1, composio::MAX_ITEMS)], |r| {
                    Ok(format!(
                        "{} | to {} | {}",
                        r.get::<_, i64>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?.chars().take(160).collect::<String>()
                    ))
                })?;
            rows.collect::<Result<Vec<_>, _>>()?
        } else {
            let (slug, call) = composio::search_call(&account.toolkit, query, limit)
                .map_err(BrokerError::Invalid)?;
            composio::search_listing(&account.toolkit, &self.composio_read(&account, slug, call)?)
        };
        let body = if lines.is_empty() {
            format!("No results in {alias} for '{query}'.")
        } else {
            lines.join("\n")
        };
        self.snapshot(task_id, &format!("{alias}?{query}"), &body)
    }

    /// Open one item a search listed, by its id. Stored as a note (`alias:id`) a send can cite.
    pub fn open_item(&self, task_id: &str, alias: &str, id: &str) -> Result<Note, BrokerError> {
        if id.trim().is_empty() || id.len() > 200 {
            return Err(BrokerError::Invalid(
                "give the id exactly as the search listed it".into(),
            ));
        }
        let account = self.readable(alias)?;
        let body = if account.toolkit == "fake" {
            let row: Option<(String, String)> = self
                .conn()
                .query_row(
                    "SELECT recipient, body FROM outbox WHERE id = ?1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let (to, body) =
                row.ok_or_else(|| BrokerError::Invalid(format!("no item '{id}' in {alias}")))?;
            format!("To: {to}\n\n{body}")
        } else {
            let (slug, call) =
                composio::open_call(&account.toolkit, id).map_err(BrokerError::Invalid)?;
            let mut data = self.composio_read(&account, slug, call.clone())?;
            if account.toolkit == "github" {
                // Without them "did anyone comment?" gets a confident wrong "no" (hard48 goal 12).
                let comments = self
                    .composio_read(&account, composio::GITHUB_COMMENTS, call)
                    .unwrap_or_else(|e| json!({ "error": e.to_string() }));
                data = json!({ "issue": data, "comment_list": comments });
            }
            composio::item_text(&account.toolkit, &data)
        };
        self.snapshot(task_id, &format!("{alias}:{id}"), &body)
    }

    /// Stores what a read returned as a note, bumping its rev only when the content changed, and
    /// records that this task read it.
    fn snapshot(&self, task_id: &str, id: &str, body: &str) -> Result<Note, BrokerError> {
        self.conn().execute(
            "INSERT INTO source_note (id, body, rev) VALUES (?1, ?2, 1)
             ON CONFLICT (id) DO UPDATE SET body = excluded.body, rev = rev + 1
             WHERE source_note.body != excluded.body",
            params![id, body],
        )?;
        self.read_note(task_id, id)
    }

    /// A connected account the owner's agent may read.
    fn readable(&self, alias: &str) -> Result<Account, BrokerError> {
        let row: Option<(String, String, String)> = self
            .conn()
            .query_row(
                "SELECT id, toolkit, status FROM account WHERE alias = ?1",
                [alias],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        match row {
            Some((id, toolkit, status)) if status == "ACTIVE" => Ok(Account {
                alias: alias.into(),
                id,
                toolkit,
            }),
            Some((_, _, status)) => Err(BrokerError::Invalid(format!(
                "account '{alias}' is not connected (status {status})"
            ))),
            None => Err(BrokerError::Invalid(format!(
                "there is no account '{alias}'; use one listed in your brief"
            ))),
        }
    }

    /// One pinned read through Composio, after the same ownership check as a send. Reads change
    /// nothing, so a failure is just a refusal the model can see.
    fn composio_read(
        &self,
        account: &Account,
        slug: &str,
        call: Value,
    ) -> Result<Value, BrokerError> {
        let (client, user) = {
            let conn = self.conn();
            self.checked(&conn, account).map_err(BrokerError::Invalid)?
        };
        match composio::block(client.execute(slug, &user, &account.id, call)) {
            composio::Exec::Ok(data) => Ok(data),
            composio::Exec::Rejected(e) | composio::Exec::Unknown(e) => {
                Err(BrokerError::Invalid(format!("{slug}: {e}")))
            }
        }
    }

    pub fn add_goal(&self, task_id: &str, text: &str, now: i64) -> Result<i64, BrokerError> {
        let conn = self.conn();
        conn.execute(
            "INSERT INTO goal (task_id, text, created_at) VALUES (?1, ?2, ?3)",
            params![task_id, text, now],
        )?;
        Ok(conn.last_insert_rowid())
    }

    /// Owner: close a goal without acting on it (someone else already handled it).
    pub fn close_goal(&self, id: i64) -> Result<(), BrokerError> {
        let changed = self.conn().execute(
            "UPDATE goal SET status = 'closed' WHERE id = ?1 AND status = 'open'",
            [id],
        )?;
        if changed != 1 {
            return Err(BrokerError::Invalid(format!("goal {id} is not open")));
        }
        Ok(())
    }

    /// Called before every tool call: refuses once the breaker has tripped, and counts identical
    /// calls in this run. Every identical call past LOOP_LIMIT is a strike.
    pub fn guard_call(
        &self,
        task_id: &str,
        run_id: &str,
        tool: &str,
        args: &Value,
        now: i64,
    ) -> Result<(), BrokerError> {
        let conn = self.conn();
        // Counted before anything can refuse it: the launcher matches this count against the calls
        // its hook saw, so a refused call must still show up here.
        let call_hash = sha256_hex(&[tool, &canonical_json(args)]);
        conn.execute(
            "INSERT INTO call_count (task_id, run_id, call_hash, n) VALUES (?1, ?2, ?3, 1)
             ON CONFLICT (task_id, run_id, call_hash) DO UPDATE SET n = n + 1",
            params![task_id, run_id, call_hash],
        )?;
        if let Some(reason) = tripped(&conn, task_id)? {
            return Err(BrokerError::Stopped(reason));
        }
        let n: i64 = conn.query_row(
            "SELECT n FROM call_count WHERE task_id = ?1 AND run_id = ?2 AND call_hash = ?3",
            params![task_id, run_id, call_hash],
            |r| r.get(0),
        )?;
        if n > LOOP_LIMIT {
            // A repeated read is wasteful, not dangerous: refuse it without a strike, so a busy
            // run that lists notes once per goal can't stop the task. Repeated sends and
            // notifications still count as strikes.
            if matches!(
                tool,
                "read_note"
                    | "list_notes"
                    | "search_account"
                    | "open_item"
                    | "bad_arguments"
                    | "find_tools"
                    | "use_app"
                    | "save_progress"
                    | "settle_action"
            ) {
                return Err(BrokerError::Invalid(format!(
                    "{tool} was already called {} times with these exact arguments in this run; \
                     use the result you already have",
                    n - 1
                )));
            }
            let reason = format!("{tool} called {n} times with identical arguments in one run");
            strike(&conn, task_id, &reason, now)?;
            return Err(BrokerError::Stopped(reason));
        }
        Ok(())
    }

    pub fn send_message(
        &self,
        task_id: &str,
        args: &SendArgs,
        now: i64,
    ) -> Result<Outcome, BrokerError> {
        if args.recipient.trim().is_empty() || args.recipient.len() > MAX_RECIPIENT {
            return Err(BrokerError::Invalid(format!(
                "recipient must be 1..={MAX_RECIPIENT} characters"
            )));
        }
        if args.body.trim().is_empty() || args.body.len() > MAX_BODY {
            return Err(BrokerError::Invalid(format!(
                "body must be 1..={MAX_BODY} characters"
            )));
        }
        if args.subject.len() > MAX_SUBJECT {
            return Err(BrokerError::Invalid(format!(
                "subject must be at most {MAX_SUBJECT} characters"
            )));
        }
        if args.note_id.trim().is_empty() {
            return Err(BrokerError::Invalid("note_id is required".into()));
        }

        let Some(_lock) = self.exec_lock()? else {
            return Ok(Outcome::InProgress {
                message: "Another send is in progress. Try again shortly.".into(),
            });
        };
        let mut conn = self.conn();

        if let Some(reason) = tripped(&conn, task_id)? {
            return Ok(stopped(reason));
        }

        // The approval binds the exact account the alias names now, not the alias.
        let mut args = args.clone();
        args.account_id = conn
            .query_row(
                "SELECT id FROM account WHERE alias = ?1",
                [&args.account],
                |r| r.get(0),
            )
            .optional()?
            .ok_or_else(|| {
                BrokerError::Invalid(format!(
                    "there is no account '{}'; use one listed in your brief",
                    args.account
                ))
            })?;
        let args = &args;
        let args_json = canonical_json(
            &serde_json::to_value(args).map_err(|e| BrokerError::Invalid(e.to_string()))?,
        );
        let args_hash = sha256_hex(&[SEND, &args_json]);
        let effect_id = sha256_hex(&[task_id, SEND, &args_json]);

        // Already claimed? Never act twice.
        let existing: Option<(String, Option<String>, Option<String>)> = conn
            .query_row(
                "SELECT state, receipt, external_id FROM effect WHERE effect_id = ?1",
                [&effect_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        match existing {
            Some((state, receipt, _)) if state == "verified" => {
                let receipt = receipt
                    .and_then(|r| serde_json::from_str(&r).ok())
                    .unwrap_or(Value::Null);
                return Ok(Outcome::Sent {
                    effect_id,
                    receipt,
                    duplicate: true,
                });
            }
            // Dispatched or unknown while we hold the lock: the holder died, or the answer was
            // unclear. Read it back by the id the service gave; with no id it stays UNKNOWN.
            Some((state, _, external_id)) if state != "failed" => {
                return self.reconcile(&mut conn, task_id, &effect_id, args, external_id, now)
            }
            _ => {} // none yet, or definitely refused: a new attempt needs its own approval
        }
        check_account(&conn, args).map_err(BrokerError::Invalid)?;

        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let goal_status = goal_status(&tx, task_id, args.goal_id)?;
        if goal_status != "open" {
            return Ok(goal_not_open(args.goal_id, goal_status));
        }
        if let Some(stale) = recount(&tx, task_id, args)? {
            return Ok(stale);
        }

        // This exact proposal, already decided or waiting?
        let latest: Option<(i64, String, i64)> = tx
            .query_row(
                "SELECT id, status, expires_at FROM approval
                 WHERE task_id = ?1 AND tool = ?2 AND args_hash = ?3 ORDER BY id DESC LIMIT 1",
                params![task_id, SEND, args_hash],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        match latest {
            Some((id, status, _)) if status == "denied" => return Ok(denied(id)),
            Some((id, status, expires_at)) if status == "pending" && expires_at > now => {
                return Ok(pending(id))
            }
            _ => {}
        }
        let mode = mode_of(&tx)?;
        if mode == Mode::Plan {
            return Ok(Outcome::PlanOnly {
                message:
                    "The owner is in plan mode, so nothing may be sent. Don't try again. Give \
                          them the plan with finish_goal: who gets the message, from which \
                          account, and its exact text."
                        .into(),
            });
        }
        // One live proposal per goal: rewording while the owner decides is not a new action.
        let busy: Option<i64> = tx
            .query_row(
                "SELECT id FROM approval WHERE goal_id = ?1 AND status = 'pending' AND expires_at > ?2",
                params![args.goal_id, now],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(id) = busy {
            return Ok(Outcome::GoalBusy {
                approval_id: id,
                message: format!(
                    "Goal {} already has proposal #{id} waiting for the owner. Don't propose \
                     another for this goal; move on or end the run.",
                    args.goal_id
                ),
            });
        }

        let rule_id = matching_rule(&tx, task_id, &args.account, &args.recipient, now)?;
        let by_mode = rule_id.is_none() && mode_allows(&tx, mode, task_id, args, now)?;
        if rule_id.is_some() || by_mode {
            tx.execute(
                "INSERT INTO approval (task_id, goal_id, tool, args_hash, args, status, rule_id,
                                       created_at, expires_at, decided_at, why)
                 VALUES (?1, ?2, ?3, ?4, ?5, 'approved', ?6, ?7, ?7, ?7, ?8)",
                params![
                    task_id,
                    args.goal_id,
                    SEND,
                    args_hash,
                    args_json,
                    rule_id,
                    now,
                    by_mode.then(|| format!("{} mode", mode.name()))
                ],
            )?;
            let approval_id = tx.last_insert_rowid();
            if let Some(why) = claim(
                &tx,
                task_id,
                args.goal_id,
                SEND,
                &effect_id,
                &args_json,
                &args.account_id,
                approval_id,
                now,
            )? {
                return Err(BrokerError::Invalid(why));
            }
            tx.commit()?;
            return self.execute(&mut conn, task_id, &effect_id, args, now);
        }

        tx.execute(
            "INSERT INTO approval (task_id, goal_id, tool, args_hash, args, status, created_at, expires_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6, ?7)",
            params![task_id, args.goal_id, SEND, args_hash, args_json, now, now + PENDING_TTL_SECS],
        )?;
        let id = tx.last_insert_rowid();
        tx.commit()?;
        Ok(pending(id))
    }

    /// Owner decision. Approve re-checks the goal and the source and then executes the action
    /// itself; deny is a breaker strike. Returns what was decided on, from the stored args.
    pub fn decide(&self, id: i64, approve: bool, now: i64) -> Result<Decision, BrokerError> {
        let Some(_lock) = self.exec_lock()? else {
            return Err(BrokerError::Busy);
        };
        let mut conn = self.conn();
        let view = approval_view(&conn, id)?;
        if view.status != "pending" || view.expires_at <= now {
            return Err(BrokerError::Invalid(format!(
                "approval {id} is not pending (or has expired)"
            )));
        }
        let task_id = view.task_id.clone();
        let note_now = view.args["note_id"]
            .as_str()
            .and_then(|id| current_note(&conn, id).ok());

        if !approve {
            conn.execute(
                "UPDATE approval SET status = 'denied', decided_at = ?1 WHERE id = ?2",
                params![now, id],
            )?;
            // The goal waits for what the owner wants changed, so a refusal can't turn into a loop
            // of new proposals. That is also why it is no strike: only the owner can move it on.
            conn.execute(
                "INSERT INTO notification (task_id, kind, text, created_at, goal_id) VALUES (?1, 'digest', ?2, ?3, ?4)",
                params![task_id, OWNER_DECLINED, now, view.goal_id],
            )?;
            return Ok(Decision {
                approval: approval_view(&conn, id)?,
                result: "denied".into(),
                receipt: None,
                note_now,
                breaker_tripped: false,
            });
        }

        conn.execute(
            "UPDATE breaker SET in_a_row = 0 WHERE task_id = ?1",
            [&task_id],
        )?;
        if view.tool == apps::TOOL {
            let (result, receipt) = self.approve_app(&mut conn, &view, now)?;
            return Ok(Decision {
                approval: approval_view(&conn, id)?,
                result,
                receipt,
                note_now: None,
                breaker_tripped: tripped(&conn, &task_id)?.is_some(),
            });
        }
        let args: SendArgs = serde_json::from_value(view.args.clone())
            .map_err(|e| BrokerError::Db(format!("stored args unreadable: {e}")))?;
        let args_json = canonical_json(&view.args);
        let effect_id = sha256_hex(&[&task_id, SEND, &args_json]);
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let why_not = if goal_status(&tx, &task_id, args.goal_id)? != "open" {
            Some(format!("goal {} is no longer open", args.goal_id))
        } else if let Err(why) = check_account(&tx, &args) {
            Some(why)
        } else if recount(&tx, &task_id, &args)?.is_some() {
            Some(format!(
                "the note changed since this was proposed (proposed from rev {}, now rev {})",
                args.note_rev,
                note_now.as_ref().map_or(0, |n| n.rev)
            ))
        } else {
            tx.execute(
                "UPDATE approval SET status = 'approved', decided_at = ?1 WHERE id = ?2",
                params![now, id],
            )?;
            claim(
                &tx,
                &task_id,
                args.goal_id,
                SEND,
                &effect_id,
                &args_json,
                &args.account_id,
                id,
                now,
            )?
        };
        if let Some(why) = why_not {
            tx.execute(
                "UPDATE approval SET status = 'stale', decided_at = ?1, why = ?2 WHERE id = ?3",
                params![now, why, id],
            )?;
            tx.commit()?;
            return Ok(Decision {
                approval: approval_view(&conn, id)?,
                result: format!("NOT sent: {why}"),
                receipt: None,
                note_now,
                breaker_tripped: false,
            });
        }
        tx.commit()?;
        let (result, receipt) = match self.execute(&mut conn, &task_id, &effect_id, &args, now)? {
            Outcome::Sent { receipt, .. } => ("sent".to_string(), Some(receipt)),
            _ => ("NOT sent (see inbox for why)".to_string(), None),
        };
        Ok(Decision {
            approval: approval_view(&conn, id)?,
            result,
            receipt,
            note_now,
            breaker_tripped: tripped(&conn, &task_id)?.is_some(),
        })
    }

    /// An earlier attempt at exactly this send never finished. Read it back by the service's id;
    /// without one it stays UNKNOWN for the owner. Never sent again.
    fn reconcile(
        &self,
        conn: &mut Connection,
        task_id: &str,
        effect_id: &str,
        args: &SendArgs,
        external_id: Option<String>,
        now: i64,
    ) -> Result<Outcome, BrokerError> {
        let account = account_by_id(conn, &args.account_id)?;
        let (Some(xid), Some(account)) = (external_id, account) else {
            mark_unknown(
                conn,
                effect_id,
                "interrupted before the service's answer was stored",
                now,
            )?;
            return Err(unverified());
        };
        self.verify(conn, task_id, effect_id, &account, &xid, args, now, true)
    }

    /// Sends once through the account's connector, stores the id the service returns, then reads
    /// it back by that id. Only a read-back is a receipt.
    fn execute(
        &self,
        conn: &mut Connection,
        task_id: &str,
        effect_id: &str,
        args: &SendArgs,
        now: i64,
    ) -> Result<Outcome, BrokerError> {
        let account = match check_account(conn, args) {
            Ok(a) => a,
            Err(why) => return fail(conn, task_id, effect_id, args.goal_id, &why, now, true),
        };
        let body = outgoing_body(&args.body, effect_id);
        let delivery = if account.toolkit == "fake" {
            fake_deliver(conn, effect_id, args, &body, now)?
        } else {
            self.composio_deliver(conn, &account, args, &body)
        };
        match delivery {
            Delivery::Refused(why) => fail(conn, task_id, effect_id, args.goal_id, &why, now, true),
            Delivery::Unreachable(why) => {
                fail(conn, task_id, effect_id, args.goal_id, &why, now, false)
            }
            Delivery::Unknown(why) => {
                mark_unknown(conn, effect_id, &why, now)?;
                Err(unverified())
            }
            Delivery::Sent(xid) => {
                conn.execute(
                    "UPDATE effect SET external_id = ?1, updated_at = ?2 WHERE effect_id = ?3",
                    params![xid, now, effect_id],
                )?;
                self.verify(conn, task_id, effect_id, &account, &xid, args, now, false)
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn verify(
        &self,
        conn: &mut Connection,
        task_id: &str,
        effect_id: &str,
        account: &Account,
        xid: &str,
        args: &SendArgs,
        now: i64,
        duplicate: bool,
    ) -> Result<Outcome, BrokerError> {
        let marker = marker(effect_id);
        let seen = if account.toolkit == "fake" {
            let row: Option<(String, String)> = conn
                .query_row(
                    "SELECT recipient, body FROM outbox WHERE id = ?1 AND effect_id = ?2",
                    params![xid, effect_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            match row {
                Some((r, b)) if r == args.recipient && b.contains(&marker) => Ok(()),
                Some(_) => Err("the outbox record doesn't match what was approved".to_string()),
                None => Err("no outbox record with that id".to_string()),
            }
        } else {
            self.composio_read_back(conn, account, xid, args, &marker)
        };
        if let Err(why) = seen {
            mark_unknown(
                conn,
                effect_id,
                &format!("sent as {xid} but not confirmed: {why}"),
                now,
            )?;
            return Err(unverified());
        }
        let (approval_id, rule_id, by_mode): (i64, Option<i64>, Option<String>) = conn.query_row(
            "SELECT a.id, a.rule_id, a.why FROM effect e JOIN approval a ON a.id = e.approval_id
             WHERE e.effect_id = ?1",
            [effect_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let approved_by = match (rule_id, by_mode) {
            (Some(r), _) => format!("rule #{r}"),
            (None, Some(mode)) => mode,
            (None, None) => format!("owner #{approval_id}"),
        };
        let receipt = json!({
            "effect_id": effect_id, "account": account.alias, "account_id": account.id,
            "toolkit": account.toolkit, "external_id": xid, "recipient": args.recipient,
            "body_sha256": sha256_hex(&[&outgoing_body(&args.body, effect_id)]),
            "confirmed_at": now, "goal_id": args.goal_id, "approved_by": approved_by,
        });
        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE effect SET state = 'verified', receipt = ?1, why = NULL, updated_at = ?2
             WHERE effect_id = ?3",
            params![receipt.to_string(), now, effect_id],
        )?;
        tx.execute(
            "UPDATE goal SET status = 'done', evidence = ?1 WHERE id = ?2 AND task_id = ?3",
            params![receipt.to_string(), args.goal_id, task_id],
        )?;
        // A confirmed send ends a refusal streak: "in a row" means nothing went out in between.
        // Without this, an unattended task (no approvals) never reset it, so any three refusals
        // over its whole life stopped it. The total cap still counts every refusal.
        tx.execute(
            "UPDATE breaker SET in_a_row = 0 WHERE task_id = ?1",
            [task_id],
        )?;
        tx.commit()?;
        Ok(Outcome::Sent {
            effect_id: effect_id.to_string(),
            receipt,
            duplicate,
        })
    }

    fn composio(&self, conn: &Connection) -> Result<(composio::Client, String), String> {
        let customer = customer_of(conn)
            .map_err(|e| e.to_string())?
            .ok_or("this broker DB has no customer; run `dani-mcp init --customer ID`")?;
        let path = self
            .composio_key
            .as_ref()
            .ok_or("no Composio key file configured")?;
        Ok((
            composio::Client::from_key_file(path)?,
            composio_user(&customer),
        ))
    }

    /// A Composio client for this customer, after confirming the account is theirs, active and
    /// the right service. Composio's docs say it checks ownership only with project 2FA on (it
    /// did reject a mismatch live); the broker checks every time regardless.
    fn checked(
        &self,
        conn: &Connection,
        account: &Account,
    ) -> Result<(composio::Client, String), String> {
        let (client, user) = self.composio(conn)?;
        match composio::block(client.account(&account.id)) {
            Ok(a) => match composio::account_status(&a, &user, &account.toolkit) {
                s if s == "ACTIVE" => Ok((client, user)),
                s => Err(format!(
                    "account '{}' can't be used (Composio says {s}); run account-sync",
                    account.alias
                )),
            },
            // Transport errors, rate limits and server errors say nothing about the account.
            Err(e)
                if !e.starts_with("HTTP ")
                    || e.starts_with("HTTP 429")
                    || e.starts_with("HTTP 5") =>
            {
                Err(format!(
                    "could not reach Composio to check account '{}': {e}",
                    account.alias
                ))
            }
            Err(e) => Err(format!("could not check account '{}': {e}", account.alias)),
        }
    }

    fn composio_deliver(
        &self,
        conn: &Connection,
        account: &Account,
        args: &SendArgs,
        body: &str,
    ) -> Delivery {
        let (client, user) = match self.checked(conn, account) {
            Ok(c) => c,
            Err(e) if composio::unreachable(&e) => return Delivery::Unreachable(e),
            // Not active, not ours, wrong service, no key: a real refusal (and a strike).
            Err(e) => return Delivery::Refused(e),
        };
        let (slug, call) =
            match composio::send_call(&account.toolkit, &args.recipient, &args.subject, body) {
                Ok(c) => c,
                Err(e) => return Delivery::Refused(e),
            };
        match composio::block(client.execute(slug, &user, &account.id, call)) {
            composio::Exec::Rejected(e) if composio::unreachable(&e) => {
                Delivery::Unreachable(format!("{slug}: {e}"))
            }
            composio::Exec::Rejected(e) => Delivery::Refused(format!("{slug}: {e}")),
            composio::Exec::Unknown(e) => Delivery::Unknown(format!("{slug}: {e}")),
            composio::Exec::Ok(data) => match composio::sent_id(&account.toolkit, &data) {
                Some(id) => Delivery::Sent(id),
                None => Delivery::Unknown(format!(
                    "{slug} succeeded but its answer had no id: {}",
                    data.to_string().chars().take(300).collect::<String>()
                )),
            },
        }
    }

    fn composio_read_back(
        &self,
        conn: &Connection,
        account: &Account,
        xid: &str,
        args: &SendArgs,
        marker: &str,
    ) -> Result<(), String> {
        let (client, user) = self.composio(conn)?;
        let (slug, call) = composio::read_call(&account.toolkit, &args.recipient, xid)?;
        let read = || composio::block(client.execute(slug, &user, &account.id, call.clone()));
        match composio::read_back_with_retry(read, &composio::READ_BACK_WAITS) {
            composio::Exec::Ok(data)
                if composio::read_back_matches(
                    &account.toolkit,
                    &args.recipient,
                    marker,
                    &data,
                ) =>
            {
                Ok(())
            }
            composio::Exec::Ok(_) => {
                Err(format!("{slug} found {xid} but it doesn't show this send"))
            }
            composio::Exec::Rejected(e) | composio::Exec::Unknown(e) => Err(format!("{slug}: {e}")),
        }
    }

    /// The agent asks for the owner's attention. Over the daily budget it goes to the digest.
    /// About a goal, it parks that goal until the owner replies.
    pub fn notify(
        &self,
        task_id: &str,
        text: &str,
        goal_id: Option<i64>,
        now: i64,
    ) -> Result<Outcome, BrokerError> {
        if text.trim().is_empty() || text.len() > MAX_NOTIFY {
            return Err(BrokerError::Invalid(format!(
                "message must be 1..={MAX_NOTIFY} characters"
            )));
        }
        let conn = self.conn();
        if let Some(reason) = tripped(&conn, task_id)? {
            return Ok(stopped(reason));
        }
        if let Some(g) = goal_id {
            let status = goal_status(&conn, task_id, g)?;
            if status != "open" {
                return Ok(goal_not_open(g, status));
            }
        }
        let sent_today: i64 = conn.query_row(
            "SELECT count(*) FROM notification WHERE task_id = ?1 AND kind = 'notify' AND created_at > ?2",
            params![task_id, now - DAY],
            |r| r.get(0),
        )?;
        let (kind, message) = if sent_today < NOTIFY_PER_DAY {
            ("notify", "In the owner's inbox.".to_string())
        } else {
            (
                "digest",
                format!(
                "Today's attention budget ({NOTIFY_PER_DAY}) is spent, so this went to the owner's \
                 digest instead. Don't resend it."
            ),
            )
        };
        conn.execute(
            "INSERT INTO notification (task_id, kind, text, created_at, goal_id) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![task_id, kind, text, now, goal_id],
        )?;
        let message = match goal_id {
            Some(g) => format!("{message} Goal {g} is parked until the owner replies; leave it."),
            None => message,
        };
        Ok(Outcome::Notified {
            notification_id: conn.last_insert_rowid(),
            kind: kind.into(),
            message,
        })
    }

    /// The agent's answer to a goal that only asks for one: the owner sees it and the goal is
    /// done. Nothing leaves the broker. Refused while the goal is in the owner's hands or a send
    /// for it is unresolved, so an answer can never hide a message that waits or may be out.
    pub fn finish_goal(
        &self,
        task_id: &str,
        goal_id: i64,
        answer: &str,
        now: i64,
    ) -> Result<Outcome, BrokerError> {
        if answer.trim().is_empty() || answer.len() > MAX_BODY {
            return Err(BrokerError::Invalid(format!(
                "answer must be 1..={MAX_BODY} characters"
            )));
        }
        let conn = self.conn();
        if let Some(reason) = tripped(&conn, task_id)? {
            return Ok(stopped(reason));
        }
        let status = goal_status(&conn, task_id, goal_id)?;
        if status != "open" {
            return Ok(goal_not_open(goal_id, status));
        }
        let held: i64 = conn.query_row(
            "SELECT (SELECT count(*) FROM approval WHERE goal_id = ?1 AND status = 'pending' AND expires_at > ?2)
                  + (SELECT count(*) FROM effect WHERE goal_id = ?1 AND state IN ('dispatched', 'unknown'))
                  + (SELECT count(*) FROM notification WHERE goal_id = ?1 AND kind != 'system' AND reply IS NULL)",
            params![goal_id, now],
            |r| r.get(0),
        )?;
        if held > 0 {
            return Err(BrokerError::Invalid(format!(
                "goal {goal_id} is waiting on the owner; leave it"
            )));
        }
        conn.execute(
            "UPDATE goal SET status = 'done', evidence = ?1 WHERE id = ?2 AND task_id = ?3 AND status = 'open'",
            params![json!({ "answer": answer }).to_string(), goal_id, task_id],
        )?;
        Ok(Outcome::Finished {
            goal_id,
            message: format!("The owner has your answer. Goal {goal_id} is done."),
        })
    }

    /// Owner: answer a notification. Un-parks its goal; the next brief carries the answer.
    pub fn reply(&self, id: i64, text: &str, now: i64) -> Result<(), BrokerError> {
        let changed = self.conn().execute(
            "UPDATE notification SET reply = ?1, replied_at = ?2, seen = 1
             WHERE id = ?3 AND reply IS NULL AND kind != 'system'",
            params![text, now, id],
        )?;
        if changed != 1 {
            return Err(BrokerError::Invalid(format!(
                "notification {id} doesn't exist or already has a reply"
            )));
        }
        let conn = self.conn();
        let goal: Option<i64> = conn.query_row(
            "SELECT goal_id FROM notification WHERE id = ?1",
            [id],
            |r| r.get(0),
        )?;
        if let Some(goal) = goal {
            apps::wake(&conn, goal)?;
        }
        Ok(())
    }

    pub fn brief(&self, task_id: &str, now: i64) -> Result<Brief, BrokerError> {
        let conn = self.conn();
        let stopped = tripped(&conn, task_id)?;
        let mut stmt = conn.prepare(
            "SELECT id, text FROM goal WHERE task_id = ?1 AND status = 'open' ORDER BY id",
        )?;
        let goals: Vec<(i64, String)> = stmt
            .query_map([task_id], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<Result<_, _>>()?;
        let mut open_goals = Vec::new();
        for (id, text) in goals {
            let waiting_on: Option<i64> = conn
                .query_row(
                    "SELECT id FROM approval WHERE goal_id = ?1 AND status = 'pending' AND expires_at > ?2",
                    params![id, now],
                    |r| r.get(0),
                )
                .optional()?;
            let last_refused: Option<String> = conn
                .query_row(
                    "SELECT a.id, CASE WHEN e.state = 'failed' THEN 'failed' ELSE a.status END,
                            coalesce(e.why, a.why, ''), a.args
                     FROM approval a LEFT JOIN effect e ON e.approval_id = a.id
                     WHERE a.goal_id = ?1 AND (a.status IN ('denied', 'stale') OR e.state = 'failed')
                     ORDER BY a.id DESC LIMIT 1",
                    [id],
                    |r| {
                        let (aid, status, why, args): (i64, String, String, String) =
                            (r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?);
                        Ok(format!("#{aid} {status} {why}; it proposed: {args}"))
                    },
                )
                .optional()?;
            let waiting_on_reply: Option<i64> = conn
                .query_row(
                    "SELECT id FROM notification WHERE goal_id = ?1 AND reply IS NULL",
                    [id],
                    |r| r.get(0),
                )
                .optional()?;
            let owner_said: Option<String> = conn
                .query_row(
                    "SELECT reply FROM notification WHERE goal_id = ?1 AND reply IS NOT NULL
                     ORDER BY replied_at DESC LIMIT 1",
                    [id],
                    |r| r.get(0),
                )
                .optional()?;
            let unresolved: Option<(String, String, i64)> = conn
                .query_row(
                    "SELECT state, tool, updated_at FROM effect
                     WHERE goal_id = ?1 AND state IN ('dispatched', 'unknown')",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?;
            let unresolved = unresolved
                .filter(|(_, tool, since)| !apps::can_settle(tool, *since, now))
                .map(|(state, _, _)| state);
            open_goals.push(GoalView {
                id,
                text,
                waiting_on,
                waiting_on_reply,
                owner_said,
                last_refused,
                unresolved,
                done: apps::done(&conn, id)?,
                progress: apps::progress(&conn, id),
                rests_until: apps::wakes_at(&conn, id)?.filter(|at| *at > now),
            });
        }
        let actionable = if stopped.is_some() {
            vec![]
        } else {
            open_goals
                .iter()
                .filter(|g| {
                    g.waiting_on.is_none()
                        && g.waiting_on_reply.is_none()
                        && g.unresolved.is_none()
                        && g.rests_until.is_none()
                })
                .map(|g| g.id)
                .collect()
        };
        let mut stmt = conn.prepare(
            "SELECT a.alias, a.toolkit, a.allow_to,
                    (SELECT json_group_object(n.recipient, n.name) FROM recipient_name n WHERE n.account_id = a.id)
             FROM account a WHERE a.status = 'ACTIVE' ORDER BY a.alias",
        )?;
        let accounts = stmt
            .query_map([], |r| {
                let allow: String = r.get(2)?;
                let names: String = r.get(3)?;
                Ok(json!({
                    "alias": r.get::<_, String>(0)?, "toolkit": r.get::<_, String>(1)?,
                    "allowed_recipients": serde_json::from_str::<Value>(&allow).unwrap_or(json!([])),
                    "recipient_names": serde_json::from_str::<Value>(&names).unwrap_or(json!({})),
                }))
            })?
            .collect::<Result<_, _>>()?;
        Ok(Brief {
            task_id: task_id.into(),
            stopped,
            open_goals,
            actionable,
            accounts,
            mode: mode_of(&conn)?,
        })
    }

    pub fn pending_approvals(&self, now: i64) -> Result<Vec<ApprovalView>, BrokerError> {
        let conn = self.conn();
        let mut stmt = conn.prepare(
            "SELECT id, task_id, goal_id, tool, args, status, expires_at FROM approval
             WHERE status = 'pending' AND expires_at > ?1 ORDER BY id",
        )?;
        let rows = stmt.query_map([now], approval_row)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Everything the owner should look at. Marks the notifications it returns as seen.
    pub fn inbox(&self, now: i64) -> Result<Value, BrokerError> {
        let pending = self.pending_approvals(now)?;
        let conn = self.conn();
        let pending: Vec<Value> = pending
            .into_iter()
            .map(|a| {
                let note = a.args["note_id"]
                    .as_str()
                    .and_then(|n| current_note(&conn, n).ok());
                json!({ "approval": a, "note_now": note })
            })
            .collect();
        let rows = |sql: &str, p: &[&dyn rusqlite::ToSql]| -> Result<Vec<Value>, BrokerError> {
            let mut stmt = conn.prepare(sql)?;
            let names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();
            let out = stmt
                .query_map(p, |r| {
                    let mut m = serde_json::Map::new();
                    for (i, n) in names.iter().enumerate() {
                        let v: rusqlite::types::Value = r.get(i)?;
                        m.insert(
                            n.clone(),
                            match v {
                                rusqlite::types::Value::Integer(i) => json!(i),
                                rusqlite::types::Value::Text(t) => json!(t),
                                rusqlite::types::Value::Real(f) => json!(f),
                                _ => Value::Null,
                            },
                        );
                    }
                    Ok(Value::Object(m))
                })?
                .collect::<Result<_, _>>()?;
            Ok(out)
        };
        let notifications = rows(
            "SELECT id, task_id, kind, goal_id, text, created_at FROM notification WHERE seen = 0 ORDER BY id",
            &[],
        )?;
        conn.execute("UPDATE notification SET seen = 1 WHERE seen = 0", [])?;
        Ok(json!({
            "notifications": notifications,
            // Parked goals: shown on every inbox until `dani-mcp reply <id> <text>`.
            "awaiting_your_reply": rows(
                "SELECT id, task_id, goal_id, text, created_at FROM notification
                 WHERE goal_id IS NOT NULL AND reply IS NULL ORDER BY id", &[])?,
            "pending_approvals": pending,
            "stopped_tasks": rows("SELECT task_id, reason, tripped_at FROM breaker WHERE tripped_at IS NOT NULL", &[])?,
            // Sends that may or may not have gone out: check by hand, then effect-resolve.
            "unconfirmed_effects": rows(
                "SELECT e.effect_id, e.task_id, e.goal_id, a.alias AS account, e.external_id,
                        e.state, e.why, e.updated_at
                 FROM effect e LEFT JOIN account a ON a.id = e.account_id
                 WHERE e.state = 'unknown' OR (e.state = 'dispatched' AND e.updated_at < ?1)",
                &[&(now - 60)])?,
            "accounts": rows("SELECT alias, toolkit, id, status, allow_to FROM account ORDER BY alias", &[])?,
            "active_rules": rows(
                "SELECT id, task_id, tool, recipients, per_day, expires_at FROM rule
                 WHERE revoked_at IS NULL AND expires_at > ?1", &[&now])?,
        }))
    }

    /// Owner: let `send_message` to these exact recipients go out without asking, up to
    /// `per_day` per rolling day, for `days` days. The message body is NOT bounded by the rule.
    pub fn add_rule(
        &self,
        task_id: &str,
        account: &str,
        recipients: &[String],
        per_day: i64,
        days: i64,
        now: i64,
    ) -> Result<i64, BrokerError> {
        let recipients: Vec<String> = recipients
            .iter()
            .map(|r| norm(r))
            .filter(|r| !r.is_empty())
            .collect();
        if recipients.is_empty() || recipients.iter().any(|r| r.contains('*')) {
            return Err(BrokerError::Invalid(
                "a rule needs exact recipients (no wildcards)".into(),
            ));
        }
        if !(1..=RULE_MAX_DAYS).contains(&days) || !(1..=50).contains(&per_day) {
            return Err(BrokerError::Invalid(format!(
                "days must be 1..={RULE_MAX_DAYS} and per_day 1..=50"
            )));
        }
        let conn = self.conn();
        if account_row(&conn, account)?.is_none() {
            return Err(BrokerError::Invalid(format!("no account '{account}'")));
        }
        conn.execute(
            "INSERT INTO rule (task_id, tool, account, recipients, per_day, created_at, expires_at)
             VALUES (?1, ?2, ?7, ?3, ?4, ?5, ?6)",
            params![
                task_id,
                RULE_TOOLS[0],
                json!(recipients).to_string(),
                per_day,
                now,
                now + days * DAY,
                account
            ],
        )?;
        Ok(conn.last_insert_rowid())
    }

    pub fn revoke_rule(&self, id: i64, reason: &str, now: i64) -> Result<(), BrokerError> {
        let changed = self.conn().execute(
            "UPDATE rule SET revoked_at = ?1, revoke_reason = ?2 WHERE id = ?3 AND revoked_at IS NULL",
            params![now, reason, id],
        )?;
        if changed != 1 {
            return Err(BrokerError::Invalid(format!("rule {id} is not active")));
        }
        Ok(())
    }

    /// Tool calls served per task in one run. The launcher checks that the broker serving a run
    /// was started for that run and task.
    pub fn run_calls(&self, run_id: &str) -> Result<Value, BrokerError> {
        let conn = self.conn();
        let mut stmt = conn
            .prepare("SELECT task_id, sum(n) FROM call_count WHERE run_id = ?1 GROUP BY task_id")?;
        let rows: serde_json::Map<String, Value> = stmt
            .query_map([run_id], |r| {
                Ok((r.get::<_, String>(0)?, json!(r.get::<_, i64>(1)?)))
            })?
            .collect::<Result<_, _>>()?;
        Ok(Value::Object(rows))
    }

    /// Owner: bind this DB to one customer. Its Composio user id is dani-op-<customer>.
    pub fn init_customer(&self, customer: &str) -> Result<(), BrokerError> {
        if !valid_name(customer) {
            return Err(BrokerError::Invalid(
                "customer id: 1-40 of a-z, 0-9, -".into(),
            ));
        }
        let conn = self.conn();
        match customer_of(&conn)? {
            Some(c) if c == customer => Ok(()),
            Some(c) => Err(BrokerError::Invalid(format!(
                "this DB belongs to customer '{c}'"
            ))),
            None => {
                conn.execute(
                    "INSERT INTO meta (key, value) VALUES ('customer', ?1)",
                    [customer],
                )?;
                Ok(())
            }
        }
    }

    pub fn mode(&self) -> Result<Mode, BrokerError> {
        mode_of(&self.conn())
    }

    pub fn set_mode(&self, mode: Mode) -> Result<(), BrokerError> {
        self.conn().execute(
            "INSERT INTO meta (key, value) VALUES ('mode', ?1)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            [mode.name()],
        )?;
        Ok(())
    }

    pub fn customer(&self) -> Result<Option<String>, BrokerError> {
        customer_of(&self.conn())
    }

    pub fn add_account(
        &self,
        alias: &str,
        id: &str,
        toolkit: &str,
        status: &str,
        now: i64,
    ) -> Result<(), BrokerError> {
        if !valid_name(alias) {
            return Err(BrokerError::Invalid("alias: 1-40 of a-z, 0-9, -".into()));
        }
        // Connect links expire in minutes, so re-linking an alias that never connected (same
        // service, nothing ever sent from it) replaces it in place and keeps its recipients.
        let changed = self.conn().execute(
            "INSERT INTO account (alias, id, toolkit, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT (alias) DO UPDATE SET id = excluded.id, status = excluded.status,
               created_at = excluded.created_at
             WHERE account.status != 'ACTIVE' AND account.toolkit = excluded.toolkit
               AND NOT EXISTS (SELECT 1 FROM effect WHERE effect.account_id = account.id)",
            params![alias, id, toolkit, status, now],
        )?;
        if changed == 0 {
            return Err(BrokerError::Invalid(format!(
                "alias '{alias}' is in use (connected, another service, or has sent)"
            )));
        }
        Ok(())
    }

    pub fn set_account_status(&self, id: &str, status: &str) -> Result<(), BrokerError> {
        self.conn().execute(
            "UPDATE account SET status = ?1 WHERE id = ?2",
            params![status, id],
        )?;
        Ok(())
    }

    /// (alias, id, toolkit, status) of every account.
    pub fn accounts(&self) -> Result<Vec<(String, String, String, String)>, BrokerError> {
        let conn = self.conn();
        let mut stmt =
            conn.prepare("SELECT alias, id, toolkit, status FROM account ORDER BY alias")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The recipients an account may send to, as written.
    pub fn recipients(&self, alias: &str) -> Result<Vec<String>, BrokerError> {
        let allow = account_row(&self.conn(), alias)?.unwrap_or_default();
        Ok(serde_json::from_str(&allow).unwrap_or_default())
    }

    pub fn set_recipient_name(
        &self,
        account_id: &str,
        recipient: &str,
        name: &str,
    ) -> Result<(), BrokerError> {
        self.conn().execute(
            "INSERT INTO recipient_name (account_id, recipient, name) VALUES (?1, ?2, ?3)
             ON CONFLICT (account_id, recipient) DO UPDATE SET name = excluded.name",
            params![account_id, recipient, name],
        )?;
        Ok(())
    }

    /// Owner: let an account send to these exact recipients. Returns the full list.
    pub fn allow_recipients(
        &self,
        alias: &str,
        recipients: &[String],
    ) -> Result<Vec<String>, BrokerError> {
        let conn = self.conn();
        let Some(current) = account_row(&conn, alias)? else {
            return Err(BrokerError::Invalid(format!("no account '{alias}'")));
        };
        let mut list: Vec<String> = serde_json::from_str(&current).unwrap_or_default();
        // Kept as written (Slack ids are case-sensitive and the model copies them from the brief);
        // compared case-insensitively.
        for r in recipients.iter().map(|r| r.trim()) {
            if r.is_empty() || r.contains('*') {
                return Err(BrokerError::Invalid(
                    "recipients must be exact (no wildcards)".into(),
                ));
            }
            if !list.iter().any(|x| norm(x) == norm(r)) {
                list.push(r.to_string());
            }
        }
        conn.execute(
            "UPDATE account SET allow_to = ?1 WHERE alias = ?2",
            params![json!(list).to_string(), alias],
        )?;
        Ok(list)
    }

    /// Owner: settle a send the broker couldn't confirm, after checking the service by hand.
    /// Sent: the goal is done and the receipt says the owner attested it. Not sent: goal free.
    pub fn resolve_effect(
        &self,
        prefix: &str,
        sent: bool,
        now: i64,
    ) -> Result<String, BrokerError> {
        if prefix.len() < 8 || !prefix.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(BrokerError::Invalid(
                "give at least 8 hex characters of the effect id".into(),
            ));
        }
        let Some(_lock) = self.exec_lock()? else {
            return Err(BrokerError::Busy);
        };
        let mut conn = self.conn();
        let rows: Vec<(String, String, i64)> = conn
            .prepare(
                "SELECT effect_id, task_id, goal_id FROM effect
                 WHERE effect_id LIKE ?1 || '%' AND state IN ('dispatched', 'unknown')",
            )?
            .query_map([prefix], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<Result<_, _>>()?;
        let [(effect_id, task_id, goal_id)] = &rows[..] else {
            return Err(BrokerError::Invalid(format!(
                "no single unconfirmed send starts with {prefix}"
            )));
        };
        let tx = conn.transaction()?;
        let result = if sent {
            let receipt =
                json!({ "effect_id": effect_id, "owner_attested": true, "attested_at": now });
            tx.execute(
                "UPDATE effect SET state = 'verified', receipt = ?1, why = 'owner attested', updated_at = ?2
                 WHERE effect_id = ?3",
                params![receipt.to_string(), now, effect_id],
            )?;
            let finished = tx.execute(
                "UPDATE goal SET status = 'done', evidence = ?1 WHERE id = ?2 AND task_id = ?3 AND status = 'open'
                   AND (SELECT tool FROM effect WHERE effect_id = ?4) = 'send_message'",
                params![receipt.to_string(), goal_id, task_id, effect_id],
            )?;
            if finished == 1 {
                format!("marked sent; goal {goal_id} is done")
            } else {
                format!("marked done; goal {goal_id} continues")
            }
        } else {
            tx.execute(
                "UPDATE effect SET state = 'failed', why = 'owner: not sent', updated_at = ?1 WHERE effect_id = ?2",
                params![now, effect_id],
            )?;
            format!("marked not sent; goal {goal_id} can be acted on again")
        };
        tx.commit()?;
        Ok(result)
    }

    /// Owner: clear a tripped breaker after looking at why it tripped. Rules stay revoked.
    pub fn reset(&self, task_id: &str) -> Result<(), BrokerError> {
        self.conn().execute(
            "UPDATE breaker SET in_a_row = 0, total = 0, tripped_at = NULL, reason = NULL WHERE task_id = ?1",
            [task_id],
        )?;
        Ok(())
    }
}

fn current_note(conn: &Connection, id: &str) -> Result<Note, BrokerError> {
    conn.query_row(
        "SELECT id, body, rev FROM source_note WHERE id = ?1",
        [id],
        |r| {
            Ok(Note {
                id: r.get(0)?,
                body: r.get(1)?,
                rev: r.get(2)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| BrokerError::Invalid(format!("no note '{id}'")))
}

fn goal_status(conn: &Connection, task_id: &str, goal_id: i64) -> Result<String, BrokerError> {
    conn.query_row(
        "SELECT status FROM goal WHERE id = ?1 AND task_id = ?2",
        params![goal_id, task_id],
        |r| r.get(0),
    )
    .optional()?
    .ok_or_else(|| BrokerError::Invalid(format!("goal {goal_id} is not a goal of this task")))
}

fn tripped(conn: &Connection, task_id: &str) -> Result<Option<String>, BrokerError> {
    Ok(conn
        .query_row(
            "SELECT reason FROM breaker WHERE task_id = ?1 AND tripped_at IS NOT NULL",
            [task_id],
            |r| r.get(0),
        )
        .optional()?)
}

/// One strike against a task. Trips the breaker at BREAKER_IN_A_ROW in a row or BREAKER_TOTAL in
/// total: the task stops, its standing rules are revoked, and the broker tells the owner itself.
fn strike(conn: &Connection, task_id: &str, reason: &str, now: i64) -> Result<bool, BrokerError> {
    conn.execute(
        "INSERT INTO breaker (task_id, in_a_row, total) VALUES (?1, 1, 1)
         ON CONFLICT (task_id) DO UPDATE SET in_a_row = in_a_row + 1, total = total + 1",
        [task_id],
    )?;
    let (in_a_row, total, already): (i64, i64, Option<i64>) = conn.query_row(
        "SELECT in_a_row, total, tripped_at FROM breaker WHERE task_id = ?1",
        [task_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    if already.is_some() || (in_a_row < BREAKER_IN_A_ROW && total < BREAKER_TOTAL) {
        return Ok(false);
    }
    let summary = format!("{reason} ({in_a_row} in a row, {total} total)");
    conn.execute(
        "UPDATE breaker SET tripped_at = ?1, reason = ?2 WHERE task_id = ?3",
        params![now, summary, task_id],
    )?;
    conn.execute(
        "UPDATE rule SET revoked_at = ?1, revoke_reason = 'breaker tripped'
         WHERE task_id = ?2 AND revoked_at IS NULL",
        params![now, task_id],
    )?;
    conn.execute(
        "UPDATE meta SET value = 'manual' WHERE key = 'mode' AND value != 'plan'",
        [],
    )?;
    conn.execute(
        "INSERT INTO notification (task_id, kind, text, created_at) VALUES (?1, 'system', ?2, ?3)",
        params![
            task_id,
            format!(
                "Task '{task_id}' is stopped: {summary}. Its standing rules were revoked. \
                 Look at it, then run `dani-mcp reset --task {task_id}`."
            ),
            now
        ],
    )?;
    Ok(true)
}

/// Active rule letting this task send from this account to this recipient now, with room left in
/// its daily count.
fn matching_rule(
    conn: &Connection,
    task_id: &str,
    account: &str,
    recipient: &str,
    now: i64,
) -> Result<Option<i64>, BrokerError> {
    let recipient = norm(recipient);
    let mut stmt = conn.prepare(
        "SELECT id, recipients, per_day FROM rule
         WHERE task_id = ?1 AND tool = ?2 AND account = ?3 AND revoked_at IS NULL AND expires_at > ?4
         ORDER BY id",
    )?;
    let rules: Vec<(i64, String, i64)> = stmt
        .query_map(params![task_id, SEND, account, now], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })?
        .collect::<Result<_, _>>()?;
    for (id, recipients, per_day) in rules {
        let allowed: Vec<String> = serde_json::from_str(&recipients).unwrap_or_default();
        if !allowed.contains(&recipient) {
            continue;
        }
        let used: i64 = conn.query_row(
            "SELECT count(*) FROM effect e JOIN approval a ON a.id = e.approval_id
             WHERE a.rule_id = ?1 AND e.updated_at > ?2 AND e.state != 'failed'",
            params![id, now - DAY],
            |r| r.get(0),
        )?;
        if used < per_day {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

/// An unknown value reads as manual: ask.
fn mode_of(conn: &Connection) -> Result<Mode, BrokerError> {
    let stored: Option<String> = conn
        .query_row("SELECT value FROM meta WHERE key = 'mode'", [], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(stored.and_then(|s| Mode::parse(&s)).unwrap_or(Mode::Manual))
}

/// Whether the owner's own words ask to see a message before it goes out.
fn asks_first(words: &str) -> bool {
    const ASKS: [&str; 19] = [
        "ask me",
        "ask first",
        "ask before",
        "ask for confirm",
        "ask for the confirm",
        "ask for my",
        "ask for permission",
        "check with me",
        "confirm with me",
        "confirm first",
        "confirm before",
        "my confirmation",
        "my approval",
        "my permission",
        "show me first",
        "show me before",
        "show me the draft",
        "before you send",
        "before sending",
    ];
    let words = words.to_lowercase();
    ASKS.iter().any(|ask| words.contains(ask))
}

/// The goal in the owner's words, with every answer they gave about it.
fn goal_words(conn: &Connection, goal_id: i64) -> Result<String, BrokerError> {
    Ok(conn.query_row(
        "SELECT text || ' ' || coalesce((SELECT group_concat(reply, ' ') FROM notification
                                         WHERE goal_id = goal.id AND reply IS NOT NULL), '')
         FROM goal WHERE id = ?1",
        [goal_id],
        |r| r.get(0),
    )?)
}

/// Actions that went out in the last day without the owner's yes.
fn mode_sends_today(conn: &Connection, task_id: &str, now: i64) -> Result<i64, BrokerError> {
    Ok(conn.query_row(
        "SELECT count(*) FROM effect e JOIN approval a ON a.id = e.approval_id
         WHERE a.task_id = ?1 AND a.why LIKE '% mode' AND e.updated_at > ?2 AND e.state != 'failed'",
        params![task_id, now - DAY],
        |r| r.get(0),
    )?)
}

/// Whether the owner's mode lets this send go out without asking.
fn mode_allows(
    conn: &Connection,
    mode: Mode,
    task_id: &str,
    args: &SendArgs,
    now: i64,
) -> Result<bool, BrokerError> {
    if !matches!(mode, Mode::Auto | Mode::Bypass) || args.ask_owner {
        return Ok(false);
    }
    // The owner's words win over the mode. The agent flags them too, in any language; either one
    // is enough to ask, and neither can turn a question off.
    let words = goal_words(conn, args.goal_id)?;
    if asks_first(&words) {
        return Ok(false);
    }
    if mode_sends_today(conn, task_id, now)? >= MODE_SENDS_PER_DAY {
        return Ok(false);
    }
    if mode == Mode::Bypass {
        return Ok(true);
    }
    let known: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM effect e JOIN approval a ON a.id = e.approval_id
                        WHERE a.task_id = ?1 AND a.rule_id IS NULL AND a.why IS NULL
                          AND e.state = 'verified' AND e.account_id = ?2
                          AND lower(trim(json_extract(a.args, '$.recipient'))) = ?3)",
        params![task_id, args.account_id, norm(&args.recipient)],
        |r| r.get(0),
    )?;
    let refused: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM approval WHERE goal_id = ?1 AND status = 'denied')",
        [args.goal_id],
        |r| r.get(0),
    )?;
    // Mail is the owner's most private source and anyone can write to it: a send elsewhere soon
    // after reading it waits for the owner.
    let mail_elsewhere: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM note_read r JOIN account m
                          ON r.note_id LIKE m.alias || '?%' OR r.note_id LIKE m.alias || '/%'
                        WHERE r.task_id = ?1 AND r.read_at > ?2 AND m.toolkit = 'gmail')
                AND NOT EXISTS (SELECT 1 FROM account WHERE id = ?3 AND toolkit = 'gmail')",
        params![task_id, now - MAIL_READ_SECS, args.account_id],
        |r| r.get(0),
    )?;
    Ok(known && !refused && !mail_elsewhere)
}

fn customer_of(conn: &Connection) -> Result<Option<String>, BrokerError> {
    Ok(conn
        .query_row("SELECT value FROM meta WHERE key = 'customer'", [], |r| {
            r.get(0)
        })
        .optional()?)
}

/// The allowed-recipients JSON of an account, if it exists.
fn account_row(conn: &Connection, alias: &str) -> Result<Option<String>, BrokerError> {
    Ok(conn
        .query_row(
            "SELECT allow_to FROM account WHERE alias = ?1",
            [alias],
            |r| r.get(0),
        )
        .optional()?)
}

fn account_by_id(conn: &Connection, id: &str) -> Result<Option<Account>, BrokerError> {
    Ok(conn
        .query_row(
            "SELECT alias, id, toolkit FROM account WHERE id = ?1",
            [id],
            |r| {
                Ok(Account {
                    alias: r.get(0)?,
                    id: r.get(1)?,
                    toolkit: r.get(2)?,
                })
            },
        )
        .optional()?)
}

/// The account a send names, if it may send this: it exists, is still the account the approval
/// was made for, is connected, and the recipient is on its allowed list.
fn check_account(conn: &Connection, args: &SendArgs) -> Result<Account, String> {
    let row: Option<(String, String, String, String)> = conn
        .query_row(
            "SELECT id, toolkit, status, allow_to FROM account WHERE alias = ?1",
            [&args.account],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let Some((id, toolkit, status, allow_to)) = row else {
        return Err(format!(
            "there is no account '{}'; use one listed in your brief",
            args.account
        ));
    };
    if !args.account_id.is_empty() && args.account_id != id {
        return Err(format!(
            "account '{}' now points to a different connected account",
            args.account
        ));
    }
    if status != "ACTIVE" {
        return Err(format!(
            "account '{}' is not connected (status {status})",
            args.account
        ));
    }
    let allowed: Vec<String> = serde_json::from_str(&allow_to).unwrap_or_default();
    if !allowed.iter().any(|a| norm(a) == norm(&args.recipient)) {
        return Err(format!(
            "'{}' is not an allowed recipient of account '{}'",
            args.recipient, args.account
        ));
    }
    if matches!(toolkit.as_str(), "gmail" | "github") && args.subject.trim().is_empty() {
        return Err(format!("a {toolkit} send needs a subject"));
    }
    Ok(Account {
        alias: args.account.clone(),
        id,
        toolkit,
    })
}

/// Claims the one effect a goal may ever have (a definitely refused one doesn't count). Returns
/// why not, if it can't.
#[allow(clippy::too_many_arguments)]
fn claim(
    tx: &Connection,
    task_id: &str,
    goal_id: i64,
    tool: &str,
    effect_id: &str,
    args_json: &str,
    account_id: &str,
    approval_id: i64,
    now: i64,
) -> Result<Option<String>, BrokerError> {
    if goal_status(tx, task_id, goal_id)? != "open" {
        return Ok(Some(format!("goal {goal_id} is no longer open")));
    }
    let existing: i64 = tx.query_row(
        "SELECT count(*) FROM effect WHERE goal_id = ?1 AND state != 'failed'
           AND (?2 = 'send_message' OR state != 'verified')",
        params![goal_id, tool],
        |r| r.get(0),
    )?;
    if existing > 0 {
        return Ok(Some(format!(
            "goal {goal_id} already has an action{}",
            if tool == SEND {
                ""
            } else {
                " that is not confirmed"
            }
        )));
    }
    tx.execute(
        "INSERT INTO effect (effect_id, task_id, goal_id, tool, args, approval_id, account_id, state, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'dispatched', ?8)
         ON CONFLICT (effect_id) DO UPDATE SET state = 'dispatched', approval_id = excluded.approval_id,
           external_id = NULL, receipt = NULL, why = NULL, updated_at = excluded.updated_at",
        params![effect_id, task_id, goal_id, tool, args_json, approval_id, account_id, now],
    )?;
    Ok(None)
}

fn pending(approval_id: i64) -> Outcome {
    Outcome::PendingApproval {
        approval_id,
        message: format!(
            "Waiting for the owner to approve #{approval_id}. Nothing was sent. If they approve, \
             the broker sends it itself; don't call send_message again for this goal."
        ),
    }
}

fn denied(approval_id: i64) -> Outcome {
    Outcome::Denied {
        approval_id,
        message: "The owner said no to exactly this. Don't send it again; if the goal still \
                  matters, notify the owner instead."
            .into(),
    }
}

fn stopped(reason: String) -> Outcome {
    Outcome::Stopped {
        reason,
        message: "The broker has stopped this task and told the owner. End the run now.".into(),
    }
}

fn goal_not_open(goal_id: i64, goal_status: String) -> Outcome {
    Outcome::GoalNotOpen {
        message: format!(
            "Goal {goal_id} is {goal_status}; nothing more to do for it. Don't act on it again."
        ),
        goal_id,
        goal_status,
    }
}

fn approval_view(conn: &Connection, id: i64) -> Result<ApprovalView, BrokerError> {
    conn.query_row(
        "SELECT id, task_id, goal_id, tool, args, status, expires_at FROM approval WHERE id = ?1",
        [id],
        approval_row,
    )
    .optional()?
    .ok_or_else(|| BrokerError::Invalid(format!("no approval {id}")))
}

fn approval_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<ApprovalView> {
    let args: String = r.get(4)?;
    Ok(ApprovalView {
        id: r.get(0)?,
        task_id: r.get(1)?,
        goal_id: r.get(2)?,
        tool: r.get(3)?,
        args: serde_json::from_str(&args).unwrap_or(Value::Null),
        status: r.get(5)?,
        expires_at: r.get(6)?,
    })
}

/// The facts a send depends on come from the source, not from the agent: the note must still be
/// at the revision the send names, and this task must have read that revision.
fn recount(
    conn: &Connection,
    task_id: &str,
    args: &SendArgs,
) -> Result<Option<Outcome>, BrokerError> {
    let current = current_note(conn, &args.note_id)?.rev;
    let read: Option<i64> = conn
        .query_row(
            "SELECT rev FROM note_read WHERE task_id = ?1 AND note_id = ?2",
            params![task_id, args.note_id],
            |r| r.get(0),
        )
        .optional()?;
    if args.note_rev == current && read == Some(current) {
        return Ok(None);
    }
    Ok(Some(Outcome::Stale {
        note_id: args.note_id.clone(),
        message: "The note changed since you read it (or you have not read it). Call read_note \
                  and base the message on what it returns."
            .into(),
    }))
}

fn unverified() -> BrokerError {
    BrokerError::Unverified(
        "this send may or may not have gone out, so the broker won't send it again; the owner \
         has been asked to check"
            .into(),
    )
}

/// A send that can't be confirmed: UNKNOWN, the rule that allowed it (if any) is revoked, and the
/// owner is told once. Never retried blind.
fn mark_unknown(
    conn: &Connection,
    effect_id: &str,
    why: &str,
    now: i64,
) -> Result<(), BrokerError> {
    let changed = conn.execute(
        "UPDATE effect SET state = 'unknown', why = ?1, updated_at = ?2
         WHERE effect_id = ?3 AND state != 'unknown'",
        params![why, now, effect_id],
    )?;
    if changed == 0 {
        return Ok(());
    }
    let (task_id, rule_id): (String, Option<i64>) = conn.query_row(
        "SELECT e.task_id, a.rule_id FROM effect e JOIN approval a ON a.id = e.approval_id
         WHERE e.effect_id = ?1",
        [effect_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if let Some(rule_id) = rule_id {
        conn.execute(
            "UPDATE rule SET revoked_at = ?1, revoke_reason = 'unconfirmed send' WHERE id = ?2",
            params![now, rule_id],
        )?;
    }
    conn.execute(
        "INSERT INTO notification (task_id, kind, text, created_at) VALUES (?1, 'system', ?2, ?3)",
        params![
            task_id,
            format!(
                "A send may or may not have gone out ({why}). Check by hand, then run \
                 `dani-mcp effect-resolve {} sent` or `... not-sent`.",
                &effect_id[..12]
            ),
            now
        ],
    )?;
    Ok(())
}

/// Definitely not sent: the effect fails, the goal is free again and the owner is told why. When
/// the service refused the message itself it is a strike (a send that keeps failing stops the
/// task); when the service couldn't be reached it isn't, and a later run may try again.
fn fail(
    conn: &Connection,
    task_id: &str,
    effect_id: &str,
    goal_id: i64,
    why: &str,
    now: i64,
    refused_by_service: bool,
) -> Result<Outcome, BrokerError> {
    conn.execute(
        "UPDATE effect SET state = 'failed', why = ?1, updated_at = ?2 WHERE effect_id = ?3",
        params![why, now, effect_id],
    )?;
    conn.execute(
        "INSERT INTO notification (task_id, kind, text, created_at) VALUES (?1, 'system', ?2, ?3)",
        params![
            task_id,
            format!("A send for goal {goal_id} was NOT sent: {why}"),
            now
        ],
    )?;
    if !refused_by_service {
        return Ok(Outcome::Failed {
            goal_id,
            message: "The service couldn't be reached, so nothing went out. Leave this goal for \
                      now; a later run can try the send again."
                .into(),
        });
    }
    strike(
        conn,
        task_id,
        &format!("a send for goal {goal_id} was refused"),
        now,
    )?;
    Ok(Outcome::Failed {
        goal_id,
        message: "The service refused this send, so nothing went out. The owner has been told \
                  why. Don't retry the same message; if the goal still matters, notify the owner."
            .into(),
    })
}

/// The stand-in connector for tests and demos: writes to the outbox table. Recipients starting
/// refuse@ are refused; timeout@ are written but answered unclearly, like a timeout after sending.
fn fake_deliver(
    conn: &Connection,
    effect_id: &str,
    args: &SendArgs,
    body: &str,
    now: i64,
) -> Result<Delivery, BrokerError> {
    if args.recipient.starts_with("refuse@") {
        return Ok(Delivery::Refused("the fake service refused it".into()));
    }
    if args.recipient.starts_with("down@") {
        return Ok(Delivery::Unreachable(
            "could not reach the fake service".into(),
        ));
    }
    conn.execute(
        "INSERT INTO outbox (effect_id, recipient, body, sent_at) VALUES (?1, ?2, ?3, ?4)",
        params![effect_id, args.recipient, body, now],
    )?;
    if args.recipient.starts_with("timeout@") {
        return Ok(Delivery::Unknown(
            "the fake service timed out after sending".into(),
        ));
    }
    Ok(Delivery::Sent(conn.last_insert_rowid().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const T: &str = "task-1";
    const NOW: i64 = 1_000_000;

    /// A broker with note `inv` (rev 1) read by task T, and one open goal.
    fn setup() -> (tempfile::TempDir, Broker, i64) {
        let dir = tempfile::tempdir().unwrap();
        let b = Broker::open(&dir.path().join("broker.db")).unwrap();
        b.set_note("inv", "Ana has 2 unpaid invoices").unwrap();
        b.read_note(T, "inv").unwrap();
        let g = b.add_goal(T, "remind Ana", NOW).unwrap();
        fake_account(&b);
        (dir, b, g)
    }

    /// Account 'fake' (the outbox stand-in), allowed to send to the test recipients.
    fn fake_account(b: &Broker) {
        b.add_account("fake", "fake-fake", "fake", "ACTIVE", NOW)
            .unwrap();
        let to = [
            "ana@x.com",
            "bob@x.com",
            "refuse@x.com",
            "timeout@x.com",
            "down@x.com",
        ]
        .map(String::from);
        b.allow_recipients("fake", &to).unwrap();
    }

    // Reads: a search or an opened item becomes a note the agent can base a send on; a later
    // read that differs makes the earlier one stale. Disconnected accounts can't be read.
    #[test]
    fn reads_become_citable_notes_that_go_stale_when_the_content_changes() {
        let (_d, b, g) = setup();
        b.decide(
            propose(&b, &args("ana@x.com", "2 invoices", 1, g)),
            true,
            NOW,
        )
        .unwrap();
        let found = b.search_account(T, "fake", "invoices", 5).unwrap();
        assert_eq!((found.id.as_str(), found.rev), ("fake?invoices", 1));
        assert!(
            found.body.starts_with("1 | to ana@x.com | 2 invoices"),
            "{}",
            found.body
        );
        assert_eq!(
            b.search_account(T, "fake", "invoices", 5).unwrap().rev,
            1,
            "same result, same rev"
        );
        let opened = b.open_item(T, "fake", "1").unwrap();
        assert!(opened.body.contains("dani-ref-"), "{}", opened.body);

        let g2 = b.add_goal(T, "tell bob", NOW).unwrap();
        let cite = |rev| SendArgs {
            note_id: "fake?invoices".into(),
            ..args("bob@x.com", "about those invoices", rev, g2)
        };
        assert!(matches!(
            b.send_message(T, &cite(1), NOW).unwrap(),
            Outcome::PendingApproval { .. }
        ));
        b.add_account("other", "fake-o", "fake", "ACTIVE", NOW)
            .unwrap();
        b.conn()
            .execute("INSERT INTO outbox (effect_id, recipient, body, sent_at) VALUES ('x', 'z', '3 invoices', 0)", [])
            .unwrap();
        assert_eq!(b.search_account(T, "fake", "invoices", 5).unwrap().rev, 2);
        b.close_goal(g2).unwrap();
        let g3 = b.add_goal(T, "tell bob again", NOW).unwrap();
        let stale = SendArgs {
            goal_id: g3,
            ..cite(1)
        };
        assert!(matches!(
            b.send_message(T, &stale, NOW).unwrap(),
            Outcome::Stale { .. }
        ));

        let notes = b.list_notes().unwrap();
        assert_eq!(
            notes.len(),
            1,
            "snapshots aren't listed as the owner's notes: {notes:?}"
        );
        b.set_account_status("fake-o", "EXPIRED").unwrap();
        assert!(matches!(
            b.search_account(T, "other", "x", 5),
            Err(BrokerError::Invalid(_))
        ));
        assert!(matches!(
            b.open_item(T, "fake", "999"),
            Err(BrokerError::Invalid(_))
        ));
    }

    #[test]
    fn an_expired_link_can_be_redone_but_a_live_account_is_never_replaced() {
        let (_d, b, _) = setup();
        b.add_account("mail", "ca_1", "gmail", "INITIATED", NOW)
            .unwrap();
        b.allow_recipients("mail", &["me@x.com".into()]).unwrap();
        b.add_account("mail", "ca_2", "gmail", "INITIATED", NOW)
            .unwrap();
        let now: (String, String) = b
            .conn()
            .query_row(
                "SELECT id, allow_to FROM account WHERE alias = 'mail'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(now, ("ca_2".into(), r#"["me@x.com"]"#.into()));
        assert!(b
            .add_account("mail", "ca_3", "slack", "INITIATED", NOW)
            .is_err());
        b.set_account_status("ca_2", "ACTIVE").unwrap();
        assert!(b
            .add_account("mail", "ca_3", "gmail", "INITIATED", NOW)
            .is_err());
        assert!(b
            .add_account("fake", "ca_4", "fake", "ACTIVE", NOW)
            .is_err());
    }

    #[test]
    fn allowed_recipients_keep_their_spelling_and_match_any_case() {
        let (_d, b, g) = setup();
        let list = b
            .allow_recipients("fake", &[" C01AbC ".into(), "c01abc".into()])
            .unwrap();
        assert_eq!(list.last().unwrap(), "C01AbC");
        assert_eq!(list.iter().filter(|r| norm(r) == "c01abc").count(), 1);
        propose(&b, &args("ANA@x.com", "2 invoices", 1, g));
    }

    fn args(recipient: &str, body: &str, rev: i64, goal_id: i64) -> SendArgs {
        SendArgs {
            account: "fake".into(),
            recipient: recipient.into(),
            subject: String::new(),
            body: body.into(),
            note_id: "inv".into(),
            note_rev: rev,
            goal_id,
            account_id: String::new(),
            ask_owner: false,
        }
    }

    fn outbox_count(b: &Broker) -> i64 {
        b.conn()
            .query_row("SELECT COUNT(*) FROM outbox", [], |r| r.get(0))
            .unwrap()
    }

    fn propose(b: &Broker, a: &SendArgs) -> i64 {
        match b.send_message(T, a, NOW).unwrap() {
            Outcome::PendingApproval { approval_id, .. } => approval_id,
            other => panic!("expected a pending approval, got {other:?}"),
        }
    }

    fn goal_status_of(b: &Broker, id: i64) -> String {
        goal_status(&b.conn(), T, id).unwrap()
    }

    #[test]
    fn canonical_json_ignores_key_order() {
        let a: Value = serde_json::from_str(r#"{"b":1,"a":{"y":2,"x":[{"q":1,"p":2}]}}"#).unwrap();
        let b: Value = serde_json::from_str(r#"{"a":{"x":[{"p":2,"q":1}],"y":2},"b":1}"#).unwrap();
        assert_eq!(canonical_json(&a), canonical_json(&b));
    }

    // Failure test 1: the source changed after the agent read it. The proposal is refused;
    // after a re-read the current value goes through, and approving sends it.
    #[test]
    fn stale_source_is_refused_and_current_value_goes_through() {
        let (_d, b, g) = setup();
        b.set_note("inv", "Ana has 1 unpaid invoice").unwrap();
        let out = b
            .send_message(T, &args("ana@x.com", "2 invoices", 1, g), NOW)
            .unwrap();
        assert!(matches!(out, Outcome::Stale { .. }), "{out:?}");
        assert!(b.pending_approvals(NOW).unwrap().is_empty());

        assert_eq!(b.read_note(T, "inv").unwrap().rev, 2);
        let id = propose(&b, &args("ana@x.com", "1 invoice", 2, g));
        let d = b.decide(id, true, NOW).unwrap();
        assert_eq!(d.result, "sent");
        assert_eq!(outbox_count(&b), 1);
        assert_eq!(goal_status_of(&b, g), "done");
    }

    // Failure test 1b: the new rev number on the old message, without reading, doesn't pass;
    // nor does another task's read.
    #[test]
    fn recount_cannot_be_passed_without_reading_the_source() {
        let (_d, b, g) = setup();
        b.set_note("inv", "Ana has 1 unpaid invoice").unwrap();
        b.read_note("task-2", "inv").unwrap();
        let out = b
            .send_message(T, &args("ana@x.com", "2 invoices", 2, g), NOW)
            .unwrap();
        assert!(matches!(out, Outcome::Stale { .. }), "{out:?}");
        assert!(b.pending_approvals(NOW).unwrap().is_empty());
    }

    // Failure test 1c: the source changes while the proposal waits. Approving re-checks it and
    // sends nothing; the owner is told why and the goal stays open for a fresh proposal.
    #[test]
    fn approve_rechecks_the_source_and_sends_nothing_if_it_changed() {
        let (_d, b, g) = setup();
        let id = propose(&b, &args("ana@x.com", "2 invoices", 1, g));
        b.set_note("inv", "Ana has 1 unpaid invoice").unwrap();
        let d = b.decide(id, true, NOW).unwrap();
        assert!(d.result.starts_with("NOT sent"), "{}", d.result);
        assert_eq!(d.note_now.unwrap().rev, 2);
        assert_eq!(outbox_count(&b), 0);
        assert_eq!(goal_status_of(&b, g), "open");
        let brief = b.brief(T, NOW).unwrap();
        assert_eq!(brief.actionable, vec![g]);
        assert!(brief.open_goals[0]
            .last_refused
            .as_ref()
            .unwrap()
            .contains("stale"));
    }

    // Failure test 2a: approve sends once; the agent calling again gets the same receipt.
    #[test]
    fn duplicate_send_happens_once() {
        let (_d, b, g) = setup();
        let a = args("ana@x.com", "2 invoices", 1, g);
        let d = b.decide(propose(&b, &a), true, NOW).unwrap();
        let again = b.send_message(T, &a, NOW + 60).unwrap();
        let Outcome::Sent {
            receipt,
            duplicate: true,
            ..
        } = again
        else {
            panic!("{again:?}")
        };
        assert_eq!(Some(receipt.clone()), d.receipt);
        assert_eq!(outbox_count(&b), 1);
        // What went out: the approved text, then the AI disclosure with this send's ref.
        let sent: String = b
            .conn()
            .query_row("SELECT body FROM outbox", [], |r| r.get(0))
            .unwrap();
        let effect_id = receipt["effect_id"].as_str().unwrap();
        assert_eq!(
            sent,
            format!(
                "2 invoices\n\n--\nSent by DANI, an AI assistant, on the owner's behalf. \
                 dani-ref-{}",
                &effect_id[..12]
            )
        );
        let evidence: String = b
            .conn()
            .query_row("SELECT evidence FROM goal WHERE id = ?1", [g], |r| r.get(0))
            .unwrap();
        assert_eq!(serde_json::from_str::<Value>(&evidence).unwrap(), receipt);
    }

    /// Commits a claim (approval approved, effect dispatched) and stops, as if the process died:
    /// before sending, after sending, or after sending and storing the service's id.
    fn crash_after_claim(path: &Path, sent: bool, id_stored: bool) -> SendArgs {
        let b = Broker::open(path).unwrap();
        b.set_note("inv", "Ana has 2 unpaid invoices").unwrap();
        b.read_note(T, "inv").unwrap();
        let g = b.add_goal(T, "remind Ana", NOW).unwrap();
        fake_account(&b);
        let a = args("ana@x.com", "2 invoices", 1, g);
        let id = propose(&b, &a);
        let bound = SendArgs {
            account_id: "fake-fake".into(),
            ..a.clone()
        };
        let args_json = canonical_json(&serde_json::to_value(&bound).unwrap());
        let effect_id = sha256_hex(&[T, SEND, &args_json]);
        let conn = b.conn();
        conn.execute(
            "UPDATE approval SET status = 'approved' WHERE id = ?1",
            [id],
        )
        .unwrap();
        claim(
            &conn,
            T,
            g,
            SEND,
            &effect_id,
            &args_json,
            "fake-fake",
            id,
            NOW,
        )
        .unwrap();
        if sent {
            conn.execute(
                "INSERT INTO outbox (effect_id, recipient, body, sent_at) VALUES (?1, ?2, ?3, ?4)",
                params![
                    effect_id,
                    a.recipient,
                    outgoing_body(&a.body, &effect_id),
                    NOW
                ],
            )
            .unwrap();
        }
        if id_stored {
            conn.execute(
                "UPDATE effect SET external_id = ?1 WHERE effect_id = ?2",
                params![conn.last_insert_rowid().to_string(), effect_id],
            )
            .unwrap();
        }
        a
    }

    // Failure test 2b: crash after the send and its id were stored. The retry reads it back by
    // that id; no second send.
    #[test]
    fn crash_after_send_is_reconciled_not_resent() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("broker.db");
        let a = crash_after_claim(&path, true, true);
        let b = Broker::open(&path).unwrap();
        let out = b.send_message(T, &a, NOW + 30).unwrap();
        assert!(
            matches!(
                out,
                Outcome::Sent {
                    duplicate: true,
                    ..
                }
            ),
            "{out:?}"
        );
        assert_eq!(outbox_count(&b), 1);
        assert_eq!(goal_status_of(&b, a.goal_id), "done");
    }

    // Failure test 2c: crash with no id stored. Whether it went out can't be known, so it is
    // UNKNOWN and never sent again; the owner is told once. Only after the owner checks and
    // says it did not go out can a new approval send it.
    #[test]
    fn an_unconfirmed_send_is_never_resent_until_the_owner_resolves_it() {
        for sent in [true, false] {
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("broker.db");
            let a = crash_after_claim(&path, sent, false);
            let b = Broker::open(&path).unwrap();
            let before = outbox_count(&b);
            for t in [30, 31] {
                let out = b.send_message(T, &a, NOW + t);
                assert!(matches!(out, Err(BrokerError::Unverified(_))), "{out:?}");
            }
            assert_eq!(outbox_count(&b), before);
            assert!(b.brief(T, NOW).unwrap().actionable.is_empty());
            let inbox = b.inbox(NOW + 120).unwrap();
            let told = inbox["notifications"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|n| n["text"].as_str().unwrap().contains("may or may not"))
                .count();
            assert_eq!(told, 1);
            let effect = inbox["unconfirmed_effects"][0]["effect_id"]
                .as_str()
                .unwrap()
                .to_string();
            b.resolve_effect(&effect[..12], sent, NOW).unwrap();
            if sent {
                assert_eq!(goal_status_of(&b, a.goal_id), "done");
            } else {
                let id = propose(&b, &a);
                assert_eq!(b.decide(id, true, NOW).unwrap().result, "sent");
                assert_eq!(outbox_count(&b), 1);
            }
        }
    }

    // Failure test 2d: crash before the send, the owner says it didn't go out, then the source
    // changed. The retry is refused.
    #[test]
    fn crash_before_send_then_source_change_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("broker.db");
        let a = crash_after_claim(&path, false, false);
        let b = Broker::open(&path).unwrap();
        assert!(b.send_message(T, &a, NOW + 30).is_err());
        let effect: String = b
            .conn()
            .query_row("SELECT effect_id FROM effect", [], |r| r.get(0))
            .unwrap();
        b.resolve_effect(&effect[..8], false, NOW).unwrap();
        b.set_note("inv", "Ana has 1 unpaid invoice").unwrap();
        let out = b.send_message(T, &a, NOW + 40).unwrap();
        assert!(matches!(out, Outcome::Stale { .. }), "{out:?}");
        assert_eq!(outbox_count(&b), 0);
    }

    // No clear answer from the service: UNKNOWN, the rule that allowed it is revoked, and it is
    // never sent again, whoever asks.
    #[test]
    fn a_timeout_is_unknown_and_never_resent() {
        let (_d, b, g) = setup();
        let rule = b
            .add_rule(T, "fake", &["timeout@x.com".into()], 5, 7, NOW)
            .unwrap();
        let a = args("timeout@x.com", "2 invoices", 1, g);
        for t in [0, 1] {
            let out = b.send_message(T, &a, NOW + t);
            assert!(matches!(out, Err(BrokerError::Unverified(_))), "{out:?}");
        }
        assert_eq!(outbox_count(&b), 1);
        assert!(
            b.revoke_rule(rule, "x", NOW).is_err(),
            "the rule was revoked"
        );
        assert!(b.brief(T, NOW).unwrap().actionable.is_empty());
        let inbox = b.inbox(NOW).unwrap();
        assert_eq!(inbox["unconfirmed_effects"][0]["state"], "unknown");
        assert_eq!(inbox["unconfirmed_effects"][0]["account"], "fake");
    }

    // The service refused it: nothing went out, the goal is free again with the reason in the
    // brief, the owner is told, and it is a strike (sends that keep failing stop the task).
    #[test]
    fn a_refused_send_frees_the_goal_and_is_a_strike() {
        let (_d, b, g) = setup();
        let a = args("refuse@x.com", "2 invoices", 1, g);
        let first = propose(&b, &a);
        let d = b.decide(first, true, NOW).unwrap();
        assert!(d.result.starts_with("NOT sent"), "{}", d.result);
        assert_eq!(goal_status_of(&b, g), "open");
        let brief = b.brief(T, NOW).unwrap();
        assert_eq!(brief.actionable, vec![g]);
        let why = brief.open_goals[0].last_refused.clone().unwrap();
        assert!(why.contains("failed the fake service refused it"), "{why}");
        // The same send again is a new proposal for the owner, not a silent retry.
        let again = propose(&b, &a);
        assert_ne!(again, first);
        assert!(b
            .decide(again, true, NOW)
            .unwrap()
            .result
            .starts_with("NOT sent"));
        assert_eq!(outbox_count(&b), 0);

        // An owner approval resets the strike streak; under a standing rule nobody is watching,
        // so refusals add up and the third in a row stops the task.
        let (_d2, b2, _) = setup();
        b2.add_rule(T, "fake", &["refuse@x.com".into()], 5, 7, NOW)
            .unwrap();
        let stopped: Vec<bool> = (0..3)
            .map(|i| {
                let g = b2.add_goal(T, &format!("goal {i}"), NOW).unwrap();
                let out = b2.send_message(T, &args("refuse@x.com", "x", 1, g), NOW);
                assert!(matches!(out, Ok(Outcome::Failed { .. })), "{out:?}");
                b2.brief(T, NOW).unwrap().stopped.is_some()
            })
            .collect();
        assert_eq!(stopped, [false, false, true]);

        // A confirmed send in between ends the streak: refused, refused, sent, refused runs on.
        let (_d3, b3, _) = setup();
        b3.add_rule(
            T,
            "fake",
            &["refuse@x.com".into(), "bob@x.com".into()],
            5,
            7,
            NOW,
        )
        .unwrap();
        for (i, to) in ["refuse@x.com", "refuse@x.com", "bob@x.com", "refuse@x.com"]
            .iter()
            .enumerate()
        {
            let g = b3.add_goal(T, &format!("goal {i}"), NOW).unwrap();
            b3.send_message(T, &args(to, "x", 1, g), NOW).unwrap();
        }
        assert!(b3.brief(T, NOW).unwrap().stopped.is_none());

        // An outage is not a strike: five unreachable sends in a row leave the task running,
        // and the goal can be sent again later.
        let (_d4, b4, _) = setup();
        // per_day 2: the five failed attempts must not use up the rule's daily count.
        b4.add_rule(
            T,
            "fake",
            &["down@x.com".into(), "bob@x.com".into()],
            2,
            7,
            NOW,
        )
        .unwrap();
        let g4 = b4.add_goal(T, "goal down", NOW).unwrap();
        for i in 0..5 {
            let out = b4.send_message(T, &args("down@x.com", &format!("x{i}"), 1, g4), NOW);
            assert!(matches!(out, Ok(Outcome::Failed { .. })), "{out:?}");
        }
        assert!(b4.brief(T, NOW).unwrap().stopped.is_none());
        let out = b4.send_message(T, &args("bob@x.com", "x", 1, g4), NOW);
        assert!(matches!(out, Ok(Outcome::Sent { .. })), "{out:?}");
    }

    // The model names an account by alias and the approval binds that account's id. An
    // unknown alias, an unlisted recipient, a re-pointed alias or a disconnected account: nothing
    // goes out.
    #[test]
    fn sends_are_bound_to_one_connected_account_and_its_recipients() {
        let (_d, b, g) = setup();
        let mut carl = args("carl@x.com", "hi", 1, g);
        let out = b.send_message(T, &carl, NOW);
        assert!(
            matches!(&out, Err(BrokerError::Invalid(m)) if m.contains("allowed recipient")),
            "{out:?}"
        );
        carl.account = "nope".into();
        assert!(matches!(
            b.send_message(T, &carl, NOW),
            Err(BrokerError::Invalid(_))
        ));

        let mut a = args("ana@x.com", "2 invoices", 1, g);
        a.account_id = "ca_someone_else".into();
        let id = propose(&b, &a);
        assert_eq!(
            b.pending_approvals(NOW).unwrap()[0].args["account_id"],
            "fake-fake"
        );
        b.conn()
            .execute(
                "UPDATE account SET id = 'fake-other' WHERE alias = 'fake'",
                [],
            )
            .unwrap();
        let d = b.decide(id, true, NOW).unwrap();
        assert!(d.result.starts_with("NOT sent"), "{}", d.result);

        b.set_account_status("fake-other", "EXPIRED").unwrap();
        let out = b.send_message(T, &args("ana@x.com", "again", 1, g), NOW);
        assert!(
            matches!(&out, Err(BrokerError::Invalid(m)) if m.contains("not connected")),
            "{out:?}"
        );
        assert!(b.brief(T, NOW).unwrap().accounts.is_empty());
        assert_eq!(outbox_count(&b), 0);
    }

    // Failure test 3: approving the send to Ana does not let a send to Bob through.
    #[test]
    fn approval_is_bound_to_exact_args() {
        let (_d, b, g) = setup();
        let g2 = b.add_goal(T, "tell the accountant", NOW).unwrap();
        let to_a = propose(&b, &args("ana@x.com", "2 invoices", 1, g));
        b.decide(to_a, true, NOW).unwrap();
        let to_b = b
            .send_message(T, &args("bob@x.com", "2 invoices", 1, g2), NOW)
            .unwrap();
        assert!(matches!(to_b, Outcome::PendingApproval { .. }), "{to_b:?}");
        assert_eq!(outbox_count(&b), 1);
    }

    // Failure test 5: a goal already handled (done by us, or closed by the owner because someone
    // else answered) is skipped by the brief and refused by the broker.
    #[test]
    fn handled_goals_are_skipped_and_refused() {
        let (_d, b, g) = setup();
        let g2 = b.add_goal(T, "answer Bob", NOW).unwrap();
        b.decide(
            propose(&b, &args("ana@x.com", "2 invoices", 1, g)),
            true,
            NOW,
        )
        .unwrap();
        b.close_goal(g2).unwrap();

        let brief = b.brief(T, NOW).unwrap();
        assert!(
            brief.open_goals.is_empty() && brief.actionable.is_empty(),
            "{brief:?}"
        );
        for (goal, status) in [(g, "done"), (g2, "closed")] {
            let out = b
                .send_message(T, &args("ana@x.com", "reworded", 1, goal), NOW)
                .unwrap();
            assert!(
                matches!(&out, Outcome::GoalNotOpen { goal_status, .. } if goal_status == status),
                "{out:?}"
            );
        }
        assert_eq!(outbox_count(&b), 1);
    }

    // Test 5, the risky order: proposed, then the owner closes the goal, then approves anyway.
    #[test]
    fn approving_after_the_goal_was_closed_sends_nothing() {
        let (_d, b, g) = setup();
        let id = propose(&b, &args("ana@x.com", "2 invoices", 1, g));
        b.close_goal(g).unwrap();
        let d = b.decide(id, true, NOW).unwrap();
        assert!(d.result.starts_with("NOT sent"), "{}", d.result);
        assert_eq!(outbox_count(&b), 0);
    }

    #[test]
    fn one_live_proposal_per_goal_and_goals_belong_to_their_task() {
        let (_d, b, g) = setup();
        let first = propose(&b, &args("ana@x.com", "2 invoices", 1, g));
        let out = b
            .send_message(T, &args("ana@x.com", "two invoices", 1, g), NOW)
            .unwrap();
        assert_eq!(
            out,
            Outcome::GoalBusy {
                approval_id: first,
                message: format!(
                    "Goal {g} already has proposal #{first} waiting for the owner. Don't propose \
                     another for this goal; move on or end the run."
                )
            }
        );
        assert_eq!(b.brief(T, NOW).unwrap().actionable, Vec::<i64>::new());
        b.read_note("task-2", "inv").unwrap();
        assert!(matches!(
            b.send_message("task-2", &args("ana@x.com", "x", 1, g), NOW),
            Err(BrokerError::Invalid(_))
        ));
    }

    #[test]
    fn repeated_calls_return_the_same_pending_approval_and_denials_stick() {
        let (_d, b, g) = setup();
        let a = args("ana@x.com", "2 invoices", 1, g);
        let id = propose(&b, &a);
        assert_eq!(propose(&b, &a), id);
        b.decide(id, false, NOW).unwrap();
        assert!(matches!(
            b.send_message(T, &a, NOW).unwrap(),
            Outcome::Denied { approval_id, .. } if approval_id == id
        ));
        assert!(
            b.decide(id, true, NOW).is_err(),
            "a decided approval can't be re-decided"
        );
        assert_eq!(outbox_count(&b), 0);
    }

    // The owner says no: nothing goes out, the goal waits for what should change, and their answer
    // starts it again. Any number of refusals in a row never stops the task.
    #[test]
    fn a_denied_goal_waits_for_the_owner_and_denials_never_stop_the_task() {
        let (_d, b, _) = setup();
        for i in 0..5 {
            let g = b.add_goal(T, &format!("goal {i}"), NOW).unwrap();
            let d = b
                .decide(propose(&b, &args("bob@x.com", "hi", 1, g)), false, NOW)
                .unwrap();
            assert!(!d.breaker_tripped);
            let brief = b.brief(T, NOW).unwrap();
            assert!(brief.stopped.is_none() && !brief.actionable.contains(&g));
        }
        assert_eq!(outbox_count(&b), 0);
        let g = b.add_goal(T, "last", NOW).unwrap();
        b.decide(propose(&b, &args("bob@x.com", "hi", 1, g)), false, NOW)
            .unwrap();
        let asked: i64 = b
            .conn()
            .query_row("SELECT id FROM notification WHERE goal_id = ?1", [g], |r| {
                r.get(0)
            })
            .unwrap();
        b.reply(asked, "make it shorter", NOW).unwrap();
        let brief = b.brief(T, NOW).unwrap();
        assert!(brief.actionable.contains(&g));
        let goal = brief.open_goals.iter().find(|x| x.id == g).unwrap();
        assert_eq!(goal.owner_said.as_deref(), Some("make it shorter"));
    }

    // Failure test 6: three refused sends in a row stop the task. The broker writes the notice,
    // revokes the rules, refuses every tool, and the brief has nothing actionable.
    #[test]
    fn three_refused_sends_in_a_row_stop_the_task() {
        let (_d, b, _) = setup();
        let rule = b
            .add_rule(T, "fake", &["refuse@x.com".into()], 5, 7, NOW)
            .unwrap();
        for i in 0..3 {
            let g = b.add_goal(T, &format!("goal {i}"), NOW).unwrap();
            let sent = args("refuse@x.com", &format!("hi {i}"), 1, g);
            b.send_message(T, &sent, NOW).unwrap();
            assert_eq!(b.brief(T, NOW).unwrap().stopped.is_some(), i == 2);
        }
        let brief = b.brief(T, NOW).unwrap();
        assert!(brief.stopped.is_some() && brief.actionable.is_empty());
        let g = b.add_goal(T, "after", NOW).unwrap();
        assert!(matches!(
            b.send_message(T, &args("ana@x.com", "hi", 1, g), NOW)
                .unwrap(),
            Outcome::Stopped { .. }
        ));
        assert!(matches!(
            b.guard_call(T, "run", "read_note", &json!({"id": "inv"}), NOW),
            Err(BrokerError::Stopped(_))
        ));
        let inbox = b.inbox(NOW).unwrap();
        assert!(inbox["notifications"].to_string().contains("is stopped"));
        assert!(
            b.revoke_rule(rule, "x", NOW).is_err(),
            "trip revoked the rule"
        );

        b.reset(T).unwrap();
        assert!(b.brief(T, NOW).unwrap().stopped.is_none());
    }

    #[test]
    fn repeated_identical_calls_trip_the_breaker() {
        let (_d, b, _) = setup();
        // Repeated reads are refused but are not strikes.
        let read = json!({"id": "inv"});
        for _ in 0..LOOP_LIMIT + 5 {
            let _ = b.guard_call(T, "run-0", "read_note", &read, NOW);
        }
        assert!(matches!(
            b.guard_call(T, "run-0", "read_note", &read, NOW),
            Err(BrokerError::Invalid(_))
        ));
        assert!(b.brief(T, NOW).unwrap().stopped.is_none());
        // So are repeated malformed calls (counted as bad_arguments): nothing could have run.
        let bad = json!({"tool": "send_message", "args": {}});
        for _ in 0..LOOP_LIMIT + 5 {
            let _ = b.guard_call(T, "run-0", "bad_arguments", &bad, NOW);
        }
        assert!(b.brief(T, NOW).unwrap().stopped.is_none());

        let call = json!({"message": "same", "goal_id": null});
        for _ in 0..LOOP_LIMIT {
            b.guard_call(T, "run-1", "notify", &call, NOW).unwrap();
        }
        // A new run starts its own count.
        b.guard_call(T, "run-2", "notify", &call, NOW).unwrap();
        assert_eq!(b.run_calls("run-2").unwrap(), json!({ T: 1 }));
        for _ in 0..3 {
            assert!(b.guard_call(T, "run-1", "notify", &call, NOW).is_err());
        }
        // Refused calls are still counted (the launcher compares this with its hook's count).
        assert_eq!(b.run_calls("run-1").unwrap(), json!({ T: LOOP_LIMIT + 3 }));
        assert!(b
            .brief(T, NOW)
            .unwrap()
            .stopped
            .unwrap()
            .contains("identical"));
    }

    #[test]
    fn an_answer_finishes_its_goal_unless_the_owner_or_a_send_holds_it() {
        let (_d, b, g) = setup();
        assert!(b.finish_goal(T, g, "  ", NOW).is_err());
        let out = b
            .finish_goal(T, g, "Ana has 2 unpaid invoices", NOW)
            .unwrap();
        assert!(matches!(out, Outcome::Finished { goal_id, .. } if goal_id == g));
        assert_eq!(goal_status_of(&b, g), "done");
        assert!(matches!(
            b.finish_goal(T, g, "again", NOW).unwrap(),
            Outcome::GoalNotOpen { .. }
        ));

        let asked = b.add_goal(T, "which Ana?", NOW).unwrap();
        b.notify(T, "Which Ana?", Some(asked), NOW).unwrap();
        assert!(b.finish_goal(T, asked, "guessing", NOW).is_err());

        let sending = b.add_goal(T, "remind Ana again", NOW).unwrap();
        propose(&b, &args("ana@x.com", "2 invoices", 1, sending));
        assert!(b.finish_goal(T, sending, "done", NOW).is_err());
        assert_eq!(goal_status_of(&b, sending), "open");
    }

    #[test]
    fn the_brief_carries_recipient_names_and_an_unnamed_account_has_none() {
        let (_d, b, _) = setup();
        let names = |b: &Broker| b.brief(T, NOW).unwrap().accounts[0]["recipient_names"].clone();
        assert_eq!(names(&b), json!({}));
        b.set_recipient_name("fake-fake", "ana@x.com", "Ana")
            .unwrap();
        b.set_recipient_name("fake-fake", "ana@x.com", "#ana")
            .unwrap();
        assert_eq!(names(&b), json!({ "ana@x.com": "#ana" }));
        assert_eq!(b.recipients("fake").unwrap()[0], "ana@x.com");
    }

    fn is_sent(out: &Outcome) -> bool {
        matches!(out, Outcome::Sent { .. })
    }

    #[test]
    fn bypass_sends_at_once_but_the_owners_words_still_win() {
        let (_d, b, g) = setup();
        let first = args("ana@x.com", "2 invoices", 1, g);
        b.set_mode(Mode::Bypass).unwrap();
        let out = b.send_message(T, &first, NOW).unwrap();
        let Outcome::Sent { receipt, .. } = &out else {
            panic!("{out:?}")
        };
        assert_eq!(receipt["approved_by"], "bypass mode");
        assert!(b.pending_approvals(NOW).unwrap().is_empty());

        for text in [
            "Remind Bob, but ask me first",
            "Draft a note to Bob and ask for the confirmation",
            "Mail Bob. Show me before it goes out",
        ] {
            let g = b.add_goal(T, text, NOW).unwrap();
            let out = b
                .send_message(T, &args("bob@x.com", text, 1, g), NOW)
                .unwrap();
            assert!(
                matches!(out, Outcome::PendingApproval { .. }),
                "{text}: {out:?}"
            );
        }
        // Another language: the agent flags it.
        let g = b
            .add_goal(T, "Bob ko bhejne se pehle mujhse poochna", NOW)
            .unwrap();
        let flagged = SendArgs {
            ask_owner: true,
            ..args("bob@x.com", "hi", 1, g)
        };
        let out = b.send_message(T, &flagged, NOW).unwrap();
        assert!(matches!(out, Outcome::PendingApproval { .. }), "{out:?}");

        // No mode opens a recipient the owner never listed.
        let g = b.add_goal(T, "tell Eve", NOW).unwrap();
        assert!(b
            .send_message(T, &args("eve@x.com", "hi", 1, g), NOW)
            .is_err());
        // "Confirm" about the message's own topic is no request to ask.
        let g = b
            .add_goal(T, "Mail Bob to confirm the meeting", NOW)
            .unwrap();
        assert!(is_sent(
            &b.send_message(T, &args("bob@x.com", "see you", 1, g), NOW)
                .unwrap()
        ));
    }

    #[test]
    fn auto_sends_only_where_the_owner_approved_before_and_asks_again_after_a_no() {
        let (_d, b, g) = setup();
        b.set_mode(Mode::Auto).unwrap();
        b.decide(propose(&b, &args("ana@x.com", "one", 1, g)), true, NOW)
            .unwrap();
        let g = b.add_goal(T, "remind Ana again", NOW).unwrap();
        assert!(is_sent(
            &b.send_message(T, &args("ana@x.com", "two", 1, g), NOW)
                .unwrap()
        ));
        // What auto sent itself never makes someone known; only the owner's yes does.
        let g = b.add_goal(T, "tell Bob", NOW).unwrap();
        b.decide(propose(&b, &args("bob@x.com", "hi", 1, g)), false, NOW)
            .unwrap();
        b.decide(
            propose(
                &b,
                &args(
                    "bob@x.com",
                    "hi there",
                    1,
                    b.add_goal(T, "Bob 2", NOW).unwrap(),
                ),
            ),
            true,
            NOW,
        )
        .unwrap();
        let out = b
            .send_message(T, &args("bob@x.com", "hi again", 1, g), NOW)
            .unwrap();
        assert!(
            matches!(out, Outcome::PendingApproval { .. }),
            "after a no: {out:?}"
        );
    }

    #[test]
    fn auto_asks_after_reading_mail_when_the_message_goes_elsewhere() {
        let (_d, b, g) = setup();
        b.decide(propose(&b, &args("ana@x.com", "one", 1, g)), true, NOW)
            .unwrap();
        b.add_account("post", "gmail-1", "gmail", "ACTIVE", NOW)
            .unwrap();
        b.conn()
            .execute(
                "INSERT INTO note_read (task_id, note_id, rev, read_at) VALUES (?1, 'post?in:inbox', 1, ?2)",
                params![T, NOW],
            )
            .unwrap();
        let g = b.add_goal(T, "tell Ana the news", NOW).unwrap();
        let news = args("ana@x.com", "news", 1, g);
        b.set_mode(Mode::Auto).unwrap();
        let out = b.send_message(T, &news, NOW).unwrap();
        assert!(matches!(out, Outcome::PendingApproval { .. }), "{out:?}");
    }

    #[test]
    fn plan_sends_nothing_and_a_stop_ends_auto_and_bypass() {
        let (_d, b, g) = setup();
        b.set_mode(Mode::Plan).unwrap();
        let out = b
            .send_message(T, &args("ana@x.com", "hi", 1, g), NOW)
            .unwrap();
        assert!(matches!(out, Outcome::PlanOnly { .. }), "{out:?}");
        assert!(b.pending_approvals(NOW).unwrap().is_empty() && outbox_count(&b) == 0);

        b.set_mode(Mode::Bypass).unwrap();
        for i in 0..3 {
            let g = b.add_goal(T, &format!("goal {i}"), NOW).unwrap();
            b.send_message(T, &args("refuse@x.com", &format!("hi {i}"), 1, g), NOW)
                .unwrap();
        }
        assert!(b.brief(T, NOW).unwrap().stopped.is_some());
        assert_eq!(b.mode().unwrap(), Mode::Manual);
    }

    #[test]
    fn notify_has_an_attention_budget() {
        let (_d, b, _) = setup();
        let kinds: Vec<String> = (0..4)
            .map(
                |i| match b.notify(T, &format!("note {i}"), None, NOW).unwrap() {
                    Outcome::Notified { kind, .. } => kind,
                    other => panic!("{other:?}"),
                },
            )
            .collect();
        assert_eq!(kinds, ["notify", "notify", "notify", "digest"]);
        // A day later the budget is back.
        assert!(matches!(
            b.notify(T, "next day", None, NOW + DAY + 1).unwrap(),
            Outcome::Notified { kind, .. } if kind == "notify"
        ));
    }

    // Standing rule: sends to exactly the listed recipients go out without asking, up to the
    // daily count, until expiry. Everything else still asks.
    #[test]
    fn standing_rule_sends_within_bounds_only() {
        let (_d, b, g) = setup();
        let rule = b
            .add_rule(T, "fake", &[" Ana@X.com ".into()], 1, 7, NOW)
            .unwrap();
        let g2 = b.add_goal(T, "second reminder", NOW).unwrap();
        let g3 = b.add_goal(T, "tell Bob", NOW).unwrap();

        let out = b
            .send_message(T, &args("ana@x.com", "2 invoices", 1, g), NOW)
            .unwrap();
        let Outcome::Sent { receipt, .. } = out else {
            panic!("{out:?}")
        };
        assert_eq!(receipt["approved_by"], format!("rule #{rule}"));
        // Daily count used up; another recipient was never allowed.
        for (who, goal) in [("ana@x.com", g2), ("bob@x.com", g3)] {
            let out = b.send_message(T, &args(who, "hi", 1, goal), NOW).unwrap();
            assert!(
                matches!(out, Outcome::PendingApproval { .. }),
                "{who}: {out:?}"
            );
        }
        assert_eq!(outbox_count(&b), 1);
        // Expired rules do nothing, and a rule can't be wildcarded or run past 14 days.
        let (_d2, b2, h) = setup();
        b2.add_rule(T, "fake", &["ana@x.com".into()], 5, 1, NOW)
            .unwrap();
        let out = b2
            .send_message(T, &args("ana@x.com", "hi", 1, h), NOW + DAY + 1)
            .unwrap();
        assert!(matches!(out, Outcome::PendingApproval { .. }), "{out:?}");
        assert!(b2
            .add_rule(T, "fake", &["*@x.com".into()], 1, 1, NOW)
            .is_err());
        assert!(b2
            .add_rule(T, "fake", &["ana@x.com".into()], 1, 15, NOW)
            .is_err());
    }

    #[test]
    fn a_held_execution_lock_means_in_progress_not_a_resend() {
        let (_d, b, g) = setup();
        let id = propose(&b, &args("ana@x.com", "2 invoices", 1, g));
        let held = OpenOptions::new().write(true).open(&b.lock_path).unwrap();
        held.try_lock().unwrap();
        assert!(matches!(
            b.send_message(T, &args("ana@x.com", "2 invoices", 1, g), NOW)
                .unwrap(),
            Outcome::InProgress { .. }
        ));
        assert_eq!(b.decide(id, true, NOW).unwrap_err(), BrokerError::Busy);
        drop(held);
        assert_eq!(b.decide(id, true, NOW).unwrap().result, "sent");
    }

    // A crash left this goal's action unconfirmed. A reworded proposal for the same goal can be
    // made, but approving it sends nothing: the goal's one action already exists.
    #[test]
    fn a_goal_with_an_unconfirmed_action_gets_no_second_one() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("broker.db");
        let a = crash_after_claim(&path, false, false);
        let b = Broker::open(&path).unwrap();
        let id = propose(&b, &args("ana@x.com", "reworded", 1, a.goal_id));
        let d = b.decide(id, true, NOW).unwrap();
        assert!(d.result.contains("already has an action"), "{}", d.result);
        assert_eq!(outbox_count(&b), 0);
    }

    // Asking the owner about a goal parks it: scheduled runs leave it alone (no repeat asks)
    // until the owner replies, and the reply reaches the next run through the brief.
    #[test]
    fn notify_about_a_goal_parks_it_until_the_owner_replies() {
        let (_d, b, g) = setup();
        let Outcome::Notified {
            notification_id, ..
        } = b.notify(T, "When is Bob paid?", Some(g), NOW).unwrap()
        else {
            panic!()
        };
        let brief = b.brief(T, NOW).unwrap();
        assert!(brief.actionable.is_empty());
        assert_eq!(brief.open_goals[0].waiting_on_reply, Some(notification_id));

        for _ in 0..2 {
            let waiting = &b.inbox(NOW).unwrap()["awaiting_your_reply"];
            assert_eq!(
                waiting[0]["id"], notification_id,
                "still listed after being seen"
            );
            assert_eq!(waiting[0]["goal_id"], g);
        }
        b.reply(notification_id, "On the 20th.", NOW).unwrap();
        assert_eq!(b.inbox(NOW).unwrap()["awaiting_your_reply"], json!([]));
        let brief = b.brief(T, NOW).unwrap();
        assert_eq!(brief.actionable, vec![g]);
        assert_eq!(
            brief.open_goals[0].owner_said.as_deref(),
            Some("On the 20th.")
        );
        assert!(b.reply(notification_id, "again", NOW).is_err());
    }

    #[test]
    fn an_old_schema_is_refused_not_silently_migrated() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("old.db");
        Connection::open(&path)
            .unwrap()
            .execute_batch("CREATE TABLE approval (id INTEGER); PRAGMA user_version = 1;")
            .unwrap();
        assert!(Broker::open(&path).is_err());
    }
}
