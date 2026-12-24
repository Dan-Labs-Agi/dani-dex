use serde::Deserialize;
use serde_json::json;

#[derive(Clone)]
pub struct MeterClient {
    base_url: String,
    http: reqwest::Client,
}

#[derive(Debug, Deserialize)]
pub struct MeterResponse {
    pub balance: i64,
    pub captured: i64,
}

#[derive(Debug)]
pub enum MeterError {
    PaymentRequired,
    Unauthorized,
    Upstream(String),
}

impl MeterClient {
    pub fn new(base_url: String) -> Self {
        Self {
            base_url: base_url.trim_end_matches('/').to_string(),
            http: reqwest::Client::new(),
        }
    }

    pub async fn ping_server(&self) -> bool {
        self.http
            .get(format!("{}/healthz", self.base_url))
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false)
    }

    pub async fn meter(&self, jwt: &str, credits: i64, idempotency_key: &str) -> Result<MeterResponse, MeterError> {
        let url = format!("{}/api/v1/meter", self.base_url);
        let body = json!({
            "estimate_credits": credits,
            "actual_credits": credits,
            "idempotency_key": idempotency_key,
        });
        let resp = self
            .http
            .post(&url)
            .header("Authorization", format!("Bearer {jwt}"))
            .json(&body)
            .send()
            .await
            .map_err(|e| MeterError::Upstream(e.to_string()))?;

        let status = resp.status();
        let text = resp.text().await.map_err(|e| MeterError::Upstream(e.to_string()))?;

        if status == reqwest::StatusCode::PAYMENT_REQUIRED {
            return Err(MeterError::PaymentRequired);
        }
        if status == reqwest::StatusCode::UNAUTHORIZED {
            return Err(MeterError::Unauthorized);
        }
        if !status.is_success() {
            return Err(MeterError::Upstream(format!("{status}: {text}")));
        }

        serde_json::from_str(&text).map_err(|e| MeterError::Upstream(e.to_string()))
    }
}
