mod auth;
mod broker;
mod composio;
mod config;
mod local;
mod meter_client;
mod platform;
mod safe_url;
mod server;

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    middleware::{from_fn_with_state, Next},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpService,
};
use rmcp::ServiceExt;
use serde_json::json;

use auth::Verifier;
use config::Config;
use meter_client::MeterClient;
use server::DaniMcp;

#[derive(Clone)]
struct HttpState {
    verifier: Verifier,
    meter: MeterClient,
    platform_ok: bool,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Local broker commands need no platform config and never open a network port.
    let argv: Vec<String> = std::env::args().collect();
    if let Some(result) = local::run_cli(&argv).await {
        return result;
    }

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::from_default_env().add_directive(tracing::Level::INFO.into()),
        )
        .init();

    config::load_dotenv();
    let cfg = match Config::from_env() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("config error: {e}");
            std::process::exit(1);
        }
    };

    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "stdio") {
        return run_stdio(cfg).await;
    }

    let cfg_for_factory = cfg.clone();
    let mcp_service = StreamableHttpService::new(
        move || Ok(DaniMcp::new(cfg_for_factory.clone())),
        LocalSessionManager::default().into(),
        Default::default(),
    );

    let platform = platform::Platform::new(
        cfg.identity_url.clone(),
        cfg.billing_url.clone(),
        cfg.service_token.clone(),
    );
    let http_state = HttpState {
        verifier: Verifier::new(cfg.auth0_domain.clone(), cfg.auth0_audience.clone()),
        meter: MeterClient::new(cfg.dani_server_url.clone()),
        platform_ok: platform.ping_identity().await,
    };

    let mcp_routes = Router::new()
        .nest_service("/mcp", mcp_service)
        .layer(from_fn_with_state(http_state.clone(), jwt_middleware));

    let app = Router::new()
        .route("/healthz", get(|| async { Json(json!({"ok": true})) }))
        .route("/readyz", get(readyz))
        .route("/api/v1/mcp", axum::routing::any(api_v1_alias))
        .merge(mcp_routes)
        .with_state(http_state);

    let addr = format!("0.0.0.0:{}", cfg.port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    tracing::info!("migrations applied");
    tracing::info!("dani-mcp listening on {addr} (streamable HTTP at /mcp)");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

async fn run_stdio(cfg: Config) -> anyhow::Result<()> {
    let jwt = std::env::var("DANI_ACCESS_TOKEN")
        .map_err(|_| anyhow::anyhow!("DANI_ACCESS_TOKEN required for stdio mode"))?;
    let verifier = Verifier::new(cfg.auth0_domain.clone(), cfg.auth0_audience.clone());
    let Some(claims) = verifier.verify(&jwt).await else {
        anyhow::bail!("DANI_ACCESS_TOKEN failed Auth0 JWT verification");
    };
    if !auth::is_user_principal(&claims.sub) {
        anyhow::bail!("DANI_ACCESS_TOKEN must be a user principal (not M2M @clients)");
    }
    tracing::info!("dani-mcp stdio transport");
    // Hold JWT on the server — rmcp spawns tool tasks that do not inherit task-locals.
    let server = DaniMcp::with_stdio_jwt(cfg, Some(jwt));
    let running = server
        .serve(rmcp::transport::io::stdio())
        .await
        .map_err(|e| anyhow::anyhow!("stdio mcp: {e}"))?;
    running
        .waiting()
        .await
        .map_err(|e| anyhow::anyhow!("stdio mcp stopped: {e}"))?;
    Ok(())
}

async fn jwt_middleware(
    State(state): State<HttpState>,
    req: Request<Body>,
    next: Next,
) -> Response {
    let token = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(crate::safe_url::bearer_token)
        .unwrap_or("");
    let Some(claims) = state.verifier.verify(token).await else {
        return (StatusCode::UNAUTHORIZED, "unauthorized").into_response();
    };
    if !auth::is_user_principal(&claims.sub) {
        return (StatusCode::UNAUTHORIZED, "machine tokens not accepted").into_response();
    }
    // Parts (with Authorization) are injected by rmcp into tool context; no task-local needed.
    let _ = claims;
    next.run(req).await
}

async fn readyz(State(s): State<HttpState>) -> impl IntoResponse {
    if s.meter.ping_server().await && s.platform_ok {
        (StatusCode::OK, Json(json!({"ready": true})))
    } else {
        (StatusCode::SERVICE_UNAVAILABLE, Json(json!({"ready": false})))
    }
}

async fn api_v1_alias() -> impl IntoResponse {
    (
        StatusCode::MOVED_PERMANENTLY,
        [("Location", "/mcp")],
        "use streamable HTTP at /mcp (OpenClaw-compatible transport)",
    )
}
