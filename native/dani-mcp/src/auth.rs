use std::sync::Arc;
use std::time::Duration;
use tokio::sync::RwLock;

use jsonwebtoken::{decode, decode_header, Algorithm, DecodingKey, Validation};
use serde::Deserialize;

tokio::task_local! {
    /// Per-request JWT set by HTTP middleware for the request task only.
    /// Do NOT rely on this after rmcp `tokio::spawn` — child tasks see an empty local.
    /// Stdio auth lives on `DaniMcp::stdio_jwt`; HTTP tools use injected `Parts`.
    pub static REQUEST_JWT: String;
}

pub fn current_jwt() -> Option<String> {
    REQUEST_JWT.try_with(|j| j.clone()).ok()
}

/// Bearer token from streamable HTTP request parts (rmcp injects `http::request::Parts`).
pub fn jwt_from_parts(parts: &http::request::Parts) -> Option<String> {
    parts
        .headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(crate::safe_url::bearer_token)
        .filter(|t| !t.is_empty())
        .map(str::to_string)
}

/// HTTP: Authorization header on injected parts.
/// Stdio: prefer `DaniMcp::stdio_jwt` (survives spawn); task-local is legacy fallback only.
pub fn resolve_jwt(parts: Option<&http::request::Parts>) -> Option<String> {
    parts
        .and_then(jwt_from_parts)
        .or_else(current_jwt)
}

/// Auth0 M2M client-credentials tokens use `sub` ending in `@clients`; reject on user routes.
pub fn is_user_principal(sub: &str) -> bool {
    !sub.is_empty() && !sub.ends_with("@clients")
}

#[cfg(test)]
mod jwt_resolve_tests {
    use super::*;
    use http::{Request, header::AUTHORIZATION};

    fn parts_with_auth(value: &str) -> http::request::Parts {
        Request::builder()
            .header(AUTHORIZATION, value)
            .body(())
            .unwrap()
            .into_parts()
            .0
    }

    #[test]
    fn jwt_from_parts_reads_bearer() {
        let parts = parts_with_auth("Bearer streamable-jwt-token");
        assert_eq!(
            jwt_from_parts(&parts).as_deref(),
            Some("streamable-jwt-token")
        );
    }

    #[test]
    fn resolve_jwt_prefers_parts_over_missing_task_local() {
        // Simulates tools/call after spawn: task_local empty, Parts still present.
        let parts = parts_with_auth("Bearer from-parts");
        assert_eq!(current_jwt(), None);
        assert_eq!(
            resolve_jwt(Some(&parts)).as_deref(),
            Some("from-parts")
        );
    }

    #[test]
    fn resolve_jwt_falls_back_to_task_local_for_stdio() {
        assert_eq!(resolve_jwt(None), None);
        let got = REQUEST_JWT.sync_scope("stdio-jwt".into(), || resolve_jwt(None));
        assert_eq!(got.as_deref(), Some("stdio-jwt"));
    }

    #[test]
    fn jwt_from_parts_rejects_empty_bearer() {
        let parts = parts_with_auth("Bearer ");
        assert_eq!(jwt_from_parts(&parts), None);
    }

    #[test]
    fn rejects_m2m_client_subjects() {
        assert!(!is_user_principal("abc123@clients"));
        assert!(is_user_principal("auth0|user-1"));
        assert!(!is_user_principal(""));
    }
}

#[derive(Deserialize, Clone)]
struct Jwk {
    kid: String,
    n: String,
    e: String,
}
#[derive(Deserialize)]
struct Jwks {
    keys: Vec<Jwk>,
}

#[derive(Deserialize)]
pub struct Claims {
    pub sub: String,
}

#[derive(Clone)]
pub struct Verifier {
    domain: String,
    audience: String,
    jwks: Arc<RwLock<Vec<Jwk>>>,
    http: reqwest::Client,
}

impl Verifier {
    pub fn new(domain: String, audience: String) -> Self {
        let domain = domain.trim_start_matches("https://").trim_end_matches('/').to_string();
        // No redirects: a JWKS 3xx to an attacker host would poison trust anchors.
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            domain,
            audience,
            jwks: Arc::new(RwLock::new(Vec::new())),
            http,
        }
    }

    fn issuer(&self) -> String {
        format!("https://{}/", self.domain)
    }

    async fn fetch(&self) {
        let url = format!("https://{}/.well-known/jwks.json", self.domain);
        if let Ok(resp) = self.http.get(url).send().await {
            if !resp.status().is_success() {
                return;
            }
            if let Ok(jwks) = resp.json::<Jwks>().await {
                *self.jwks.write().await = jwks.keys;
            }
        }
    }

    async fn key_for(&self, kid: &str) -> Option<Jwk> {
        if let Some(k) = self.jwks.read().await.iter().find(|k| k.kid == kid).cloned() {
            return Some(k);
        }
        self.fetch().await;
        self.jwks.read().await.iter().find(|k| k.kid == kid).cloned()
    }

    pub async fn verify(&self, token: &str) -> Option<Claims> {
        if token.is_empty() {
            return None;
        }
        let header = decode_header(token).ok()?;
        // Reject alg=none / HS* before key lookup (Validation also enforces RS256).
        if header.alg != Algorithm::RS256 {
            return None;
        }
        let kid = header.kid?;
        let jwk = self.key_for(&kid).await?;
        let key = DecodingKey::from_rsa_components(&jwk.n, &jwk.e).ok()?;
        let mut v = Validation::new(Algorithm::RS256);
        v.set_audience(&[&self.audience]);
        v.set_issuer(&[self.issuer()]);
        decode::<Claims>(token, &key, &v).ok().map(|d| d.claims)
    }
}
