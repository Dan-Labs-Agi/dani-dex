use serde_json::Value;

#[derive(Clone)]
pub struct Platform {
    identity_url: String,
    billing_url: String,
    service_token: String,
    http: reqwest::Client,
}

impl Platform {
    pub fn new(identity_url: String, billing_url: String, service_token: String) -> Self {
        Self {
            identity_url: identity_url.trim_end_matches('/').to_string(),
            billing_url: billing_url.trim_end_matches('/').to_string(),
            service_token,
            http: reqwest::Client::new(),
        }
    }

    pub async fn profile(&self, jwt: &str) -> Result<Value, String> {
        let url = format!("{}/v1/profile", self.identity_url);
        let resp = self
            .http
            .get(&url)
            .header("Authorization", format!("Bearer {jwt}"))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("identity profile: {}", resp.status()));
        }
        resp.json().await.map_err(|e| e.to_string())
    }

    /// Resolve user id via service token + verified Auth0 `sub` (confused-deputy safe).
    /// Never trust a client-supplied user id for service-token entitlement calls.
    pub async fn user_id_for_subject(&self, subject: &str) -> Result<String, String> {
        if subject.is_empty() || subject.len() > 256 {
            return Err("invalid subject".into());
        }
        let resp = self
            .http
            .get(format!("{}/v1/identities", self.identity_url))
            .query(&[("subject", subject)])
            .header("Authorization", format!("Bearer {}", self.service_token))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("identity by subject: {}", resp.status()));
        }
        let v: Value = resp.json().await.map_err(|e| e.to_string())?;
        v.get("id")
            .and_then(|x| x.as_str())
            .map(str::to_string)
            .ok_or_else(|| "identity missing id".into())
    }

    pub async fn entitlement(&self, user_id: &str) -> Result<Value, String> {
        if user_id.is_empty() || user_id.len() > 64 {
            return Err("invalid user id".into());
        }
        let url = format!("{}/api/v1/entitlement/{user_id}", self.billing_url);
        let resp = self
            .http
            .get(&url)
            .header("Authorization", format!("Bearer {}", self.service_token))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("billing entitlement: {}", resp.status()));
        }
        resp.json().await.map_err(|e| e.to_string())
    }

    pub async fn ping_identity(&self) -> bool {
        self.http
            .get(format!("{}/healthz", self.identity_url))
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false)
    }
}
