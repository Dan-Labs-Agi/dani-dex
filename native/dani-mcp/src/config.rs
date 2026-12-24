#[derive(Clone)]
pub struct Config {
    pub port: u16,
    pub dani_server_url: String,
    pub identity_url: String,
    pub billing_url: String,
    pub service_token: String,
    pub auth0_domain: String,
    pub auth0_audience: String,
    pub meter_credits: i64,
    pub tool_prefix: String,
}

fn require(key: &str) -> Result<String, String> {
    match std::env::var(key) {
        Ok(v) if !v.is_empty() && v != "changeme" && !v.contains("xxx") => Ok(v),
        _ => Err(format!("required env {key} is missing or a placeholder")),
    }
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        Ok(Self {
            port: std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8791),
            dani_server_url: crate::safe_url::validate_platform_url(
                &std::env::var("DANI_SERVER_URL").unwrap_or_else(|_| "http://localhost:8789".into()),
                "DANI_SERVER_URL",
            )?,
            identity_url: crate::safe_url::validate_platform_url(
                &std::env::var("IDENTITY_URL").unwrap_or_else(|_| "http://localhost:8787".into()),
                "IDENTITY_URL",
            )?,
            billing_url: crate::safe_url::validate_platform_url(
                &std::env::var("BILLING_URL").unwrap_or_else(|_| "http://localhost:8788".into()),
                "BILLING_URL",
            )?,
            service_token: require("DANI_SERVICE_TOKEN")?,
            auth0_domain: require("AUTH0_DOMAIN")?,
            auth0_audience: require("AUTH0_AUDIENCE")?,
            meter_credits: std::env::var("METER_CREDITS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(1)
                .max(1),
            tool_prefix: std::env::var("MCP_TOOL_PREFIX").unwrap_or_else(|_| "dani".into()),
        })
    }

    pub fn namespaced(&self, tool: &str) -> String {
        format!("{}:{tool}", self.tool_prefix)
    }
}

pub fn load_dotenv() {
    if let Ok(text) = std::fs::read_to_string(".env") {
        for line in text.lines() {
            if let Some((k, v)) = line.split_once('=') {
                let (k, v) = (k.trim(), v.trim());
                if !k.is_empty() && !k.starts_with('#') && std::env::var(k).is_err() {
                    std::env::set_var(k, v);
                }
            }
        }
    }
}
