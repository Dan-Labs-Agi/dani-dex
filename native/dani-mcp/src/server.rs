use std::sync::Arc;

use rmcp::{
    handler::server::{router::tool::ToolRouter, wrapper::Parameters},
    model::*,
    schemars, tool, tool_handler, tool_router,
    ErrorData as McpError, RoleServer, ServerHandler,
};
use rmcp::service::RequestContext;
use schemars::JsonSchema;
use serde::Deserialize;

use crate::auth::{Claims, Verifier};
use crate::config::Config;
use crate::meter_client::{MeterClient, MeterError};
use crate::platform::Platform;

#[derive(Clone)]
pub struct DaniMcp {
    cfg: Arc<Config>,
    meter: MeterClient,
    platform: Platform,
    verifier: Verifier,
    /// Stdio JWT must live on the server struct: rmcp `tokio::spawn`s tool
    /// handlers, and task-locals do not inherit across spawn.
    stdio_jwt: Option<Arc<str>>,
    tool_router: ToolRouter<Self>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct PingArgs {
    message: String,
}

impl DaniMcp {
    pub fn new(cfg: Config) -> Self {
        Self::with_stdio_jwt(cfg, None)
    }

    pub fn with_stdio_jwt(cfg: Config, jwt: Option<String>) -> Self {
        let verifier = Verifier::new(cfg.auth0_domain.clone(), cfg.auth0_audience.clone());
        let cfg = Arc::new(cfg);
        Self {
            meter: MeterClient::new(cfg.dani_server_url.clone()),
            platform: Platform::new(
                cfg.identity_url.clone(),
                cfg.billing_url.clone(),
                cfg.service_token.clone(),
            ),
            verifier,
            cfg,
            stdio_jwt: jwt.map(Arc::<str>::from),
            tool_router: Self::tool_router(),
        }
    }

    fn raw_jwt(&self, ctx: &RequestContext<RoleServer>) -> Result<String, McpError> {
        let parts = ctx.extensions.get::<http::request::Parts>();
        crate::auth::resolve_jwt(parts)
            .or_else(|| self.stdio_jwt.as_ref().map(|j| j.to_string()))
            .ok_or_else(|| McpError::invalid_request("missing auth token", None))
    }

    /// Fail closed: JWT must be present AND cryptographically verified (stdio + HTTP).
    async fn require_auth(
        &self,
        ctx: &RequestContext<RoleServer>,
    ) -> Result<(String, Claims), McpError> {
        let jwt = self.raw_jwt(ctx)?;
        let claims = self
            .verifier
            .verify(&jwt)
            .await
            .ok_or_else(|| McpError::invalid_request("unauthorized", None))?;
        if !crate::auth::is_user_principal(&claims.sub) {
            return Err(McpError::invalid_request("unauthorized", None));
        }
        Ok((jwt, claims))
    }

    /// Stable per JSON-RPC request so client retries do not double-debit.
    pub fn meter_idempotency_key(tool: &str, request_id: &RequestId) -> String {
        format!("mcp:{tool}:{request_id}")
    }

    async fn meter_action(
        &self,
        ctx: &RequestContext<RoleServer>,
        tool: &str,
        credits: i64,
    ) -> Result<i64, McpError> {
        let (jwt, _claims) = self.require_auth(ctx).await?;
        let idem = Self::meter_idempotency_key(tool, &ctx.id);
        match self.meter.meter(&jwt, credits, &idem).await {
            Ok(m) => Ok(m.balance),
            Err(MeterError::PaymentRequired) => Err(McpError::invalid_request(
                "insufficient credits — top up at dani billing",
                None,
            )),
            Err(MeterError::Unauthorized) => Err(McpError::invalid_request("unauthorized", None)),
            Err(MeterError::Upstream(e)) => Err(McpError::internal_error(format!("meter: {e}"), None)),
        }
    }
}

#[tool_router]
impl DaniMcp {
    #[tool(
        name = "dani:ping",
        description = "Echo a message. Debits credits via dani-server Reserve→Capture."
    )]
    async fn ping(
        &self,
        Parameters(args): Parameters<PingArgs>,
        ctx: RequestContext<RoleServer>,
    ) -> Result<String, McpError> {
        let balance = self
            .meter_action(&ctx, "ping", self.cfg.meter_credits)
            .await?;
        Ok(format!("pong: {}\n(balance: {balance})", args.message))
    }

    #[tool(
        name = "dani:balance",
        description = "Return credit balance after a meter check (debits 1 credit)."
    )]
    async fn balance(&self, ctx: RequestContext<RoleServer>) -> Result<String, McpError> {
        // Contract is hard-coded to 1 — do not use METER_CREDITS (that is for ping).
        let balance = self.meter_action(&ctx, "balance", 1).await?;
        Ok(format!("balance: {balance} credits"))
    }

    #[tool(
        name = "dani:profile",
        description = "Read signed-in user profile from dani-identity.",
        annotations(read_only_hint = true)
    )]
    async fn profile(&self, ctx: RequestContext<RoleServer>) -> Result<String, McpError> {
        let (jwt, _claims) = self.require_auth(&ctx).await?;
        let profile = self
            .platform
            .profile(&jwt)
            .await
            .map_err(|e| McpError::internal_error(e, None))?;
        Ok(serde_json::to_string_pretty(&profile).unwrap_or_else(|_| "{}".into()))
    }

    #[tool(
        name = "dani:entitlement",
        description = "Effective plan + limits from billing LOCAL catalog (never Razorpay).",
        annotations(read_only_hint = true)
    )]
    async fn entitlement(&self, ctx: RequestContext<RoleServer>) -> Result<String, McpError> {
        // Bind service-token entitlement to verified JWT `sub` — never profile.id from
        // a possibly confused upstream JSON body (confused deputy).
        let (_jwt, claims) = self.require_auth(&ctx).await?;
        let user_id = self
            .platform
            .user_id_for_subject(&claims.sub)
            .await
            .map_err(|e| McpError::internal_error(e, None))?;
        let ent = self
            .platform
            .entitlement(&user_id)
            .await
            .map_err(|e| McpError::internal_error(e, None))?;
        Ok(serde_json::to_string_pretty(&ent).unwrap_or_else(|_| "{}".into()))
    }
}

#[tool_handler(
    instructions = "DANI hosted MCP — same account as Ink CLI + web. \
        Metered: dani:ping, dani:balance (debit via dani-server). \
        Free reads: dani:profile, dani:entitlement. \
        Tools are namespaced (dani:*) like OpenClaw server:tool."
)]
impl ServerHandler for DaniMcp {
    fn get_info(&self) -> ServerInfo {
        let mut info = ServerInfo::default();
        info.protocol_version = ProtocolVersion::V_2024_11_05;
        info.capabilities = ServerCapabilities::builder().enable_tools().build();
        info.server_info.name = "dani-mcp".into();
        info.server_info.version = "0.2.0".into();
        info.server_info.title = Some("DANI Hosted MCP".into());
        info
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server() -> DaniMcp {
        std::env::set_var(
            "DANI_SERVICE_TOKEN",
            "not-a-secret-token-for-tests",
        );
        std::env::set_var("AUTH0_DOMAIN", "danlab.us.auth0.com");
        std::env::set_var("AUTH0_AUDIENCE", "https://identity.danlab.dev");
        DaniMcp::new(Config::from_env().unwrap())
    }

    #[test]
    fn server_info_has_tools_capability() {
        let s = server();
        let info = s.get_info();
        assert!(info.capabilities.tools.is_some());
        assert_eq!(info.server_info.name, "dani-mcp");
    }

    #[test]
    fn meter_idempotency_key_stable_for_same_request_id() {
        let id = RequestId::Number(42);
        let a = DaniMcp::meter_idempotency_key("ping", &id);
        let b = DaniMcp::meter_idempotency_key("ping", &id);
        assert_eq!(a, b);
        assert_eq!(a, "mcp:ping:42");
        assert_ne!(
            DaniMcp::meter_idempotency_key("balance", &id),
            a,
            "tool name must scope the key"
        );
    }

    #[test]
    fn stdio_jwt_held_on_server_without_task_local() {
        // After rmcp tokio::spawn, task-local is empty — JWT must be on the struct.
        assert!(crate::auth::current_jwt().is_none());
        let s = DaniMcp::with_stdio_jwt(Config::from_env().unwrap(), Some("stdio-held-jwt".into()));
        assert_eq!(s.stdio_jwt.as_deref(), Some("stdio-held-jwt"));
    }
}
