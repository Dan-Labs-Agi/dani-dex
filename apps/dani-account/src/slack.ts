import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { SLACK_DELIVERY_BODY_BYTES_LIMIT } from "@dani-dex/contracts/signal-protocol/messages";
import {
  SLACK_EVENTS_PATH,
  SLACK_ROUTE_TEAMS_LIMIT,
  type SlackRouteTeam,
} from "@dani-dex/contracts/signal-protocol/slack-route";
import { SLACK_BOT_SCOPES } from "@dani-dex/contracts/slack-app";
import { isRawP256PublicKey, sealSlackWorkspaceGrant } from "@dani-dex/contracts/slack-workspace-grant";

export interface SlackEnv {
  DB: D1Database;
  SIGNAL: DurableObjectNamespace;
  SLACK_CLIENT_ID?: string;
  SLACK_CLIENT_SECRET?: string;
  SLACK_STATE_SECRET?: string;
  SLACK_SIGNING_SECRET?: string;
}

interface SlackState {
  uid: string;
  hostId: string;
  nonce: string;
  key: string;
  expires: number;
  returnUrl?: string;
}

const CALLBACK = "/v2/slack/callback";
const STATE_TTL = 10 * 60_000;
const SLACK_ID = /^[A-Z0-9]{1,32}$/u;
const HOST_ID = /^[a-zA-Z0-9-]{1,128}$/u;
const NONCE = /^[A-Za-z0-9_-]{16,128}$/u;
const DEV_RETURN = /^http:\/\/127\.0\.0\.1:[0-9]{2,5}\/slack-workspace$/u;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function slackError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
}

export const slackUnavailable = () => slackError(503, "slack_unavailable", "Slack is not available. Try again.");

function hmac(secret: string, operation: "sign" | "verify") {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [operation]);
}

function base64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (value) => value.charCodeAt(0));
}

function slackConfig(env: SlackEnv) {
  const { SLACK_CLIENT_ID: id, SLACK_CLIENT_SECRET: secret, SLACK_STATE_SECRET: state } = env;
  return id && secret && state && encoder.encode(state).byteLength >= 32 ? { id, secret, state } : null;
}

async function signState(key: string, state: SlackState): Promise<string> {
  const data = base64Url(encoder.encode(JSON.stringify(state)));
  const signature = await crypto.subtle.sign("HMAC", await hmac(key, "sign"), encoder.encode(data));
  return `${data}.${base64Url(new Uint8Array(signature))}`;
}

async function verifyState(key: string, state: string): Promise<SlackState | null> {
  if (state.length > 2_048) return null;
  const [data, signature, extra] = state.split(".");
  if (!data || !signature || extra !== undefined) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmac(key, "verify"),
      decodeBase64Url(signature),
      encoder.encode(data),
    );
    if (!valid) return null;
    const value = JSON.parse(decoder.decode(decodeBase64Url(data)));
    if (!isDynamicRecord(value)) return null;
    const { uid, hostId, nonce, key: hostKey, expires, returnUrl } = value;
    if (
      typeof uid !== "string" ||
      typeof hostId !== "string" ||
      !HOST_ID.test(hostId) ||
      typeof nonce !== "string" ||
      !NONCE.test(nonce) ||
      typeof hostKey !== "string" ||
      !isRawP256PublicKey(hostKey) ||
      typeof expires !== "number" ||
      expires <= Date.now() ||
      (returnUrl !== undefined && (typeof returnUrl !== "string" || !DEV_RETURN.test(returnUrl)))
    )
      return null;
    return { uid, hostId, nonce, key: hostKey, expires, returnUrl };
  } catch {
    return null;
  }
}

async function ownsHost(env: SlackEnv, hostId: string, uid: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT user_id FROM remote_hosts WHERE host_id = ?")
    .bind(hostId)
    .first<{ user_id: string }>();
  return row?.user_id === uid;
}

async function authorize(req: Request, env: SlackEnv, url: URL, uid: string | null): Promise<Response> {
  if (!uid) return slackError(401, "unauthorized", "Sign in is required.");
  const config = slackConfig(env);
  if (!config) return slackError(503, "slack_not_configured", "The Dani Slack app is not configured.");
  const input = await req.json().catch(() => null);
  if (!isDynamicRecord(input)) return slackError(400, "invalid_slack_request", "The Slack sign-in request is invalid.");
  const { hostId, hostNonce, hostPublicKey, returnUrl } = input;
  if (
    typeof hostId !== "string" ||
    !HOST_ID.test(hostId) ||
    typeof hostNonce !== "string" ||
    !NONCE.test(hostNonce) ||
    typeof hostPublicKey !== "string" ||
    !isRawP256PublicKey(hostPublicKey) ||
    (returnUrl !== undefined && (typeof returnUrl !== "string" || !DEV_RETURN.test(returnUrl)))
  ) {
    return slackError(400, "invalid_slack_request", "The Slack sign-in request is invalid.");
  }
  const host = hostId.toLowerCase();
  if (!(await ownsHost(env, host, uid)))
    return slackError(403, "forbidden", "Only the owner of this server can connect Slack.");
  const state = await signState(config.state, {
    uid,
    hostId: host,
    nonce: hostNonce,
    key: hostPublicKey,
    expires: Date.now() + STATE_TTL,
    returnUrl,
  });
  const target = new URL("https://slack.com/oauth/v2/authorize");
  target.search = new URLSearchParams({
    client_id: config.id,
    scope: SLACK_BOT_SCOPES.join(","),
    redirect_uri: new URL(CALLBACK, url).href,
    state,
  }).toString();
  return Response.json({ authorizeUrl: target.href }, { headers: { "Cache-Control": "no-store" } });
}

async function callback(env: SlackEnv, url: URL): Promise<Response> {
  const config = slackConfig(env);
  if (!config) return slackError(503, "slack_not_configured", "The Dani Slack app is not configured.");
  const code = url.searchParams.get("code");
  if (!code) return slackError(400, "slack_cancelled", "The Slack install was cancelled.");
  const state = await verifyState(config.state, url.searchParams.get("state") ?? "");
  if (!state || !(await ownsHost(env, state.hostId, state.uid)))
    return slackError(400, "slack_state_invalid", "The Slack sign-in expired. Start it again.");
  const response = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${config.id}:${config.secret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ code, redirect_uri: new URL(CALLBACK, url).href }),
    signal: AbortSignal.timeout(10_000),
    redirect: "manual",
  });
  const body = await response.json().catch(() => null);
  if (
    !isDynamicRecord(body) ||
    body.ok !== true ||
    !response.ok ||
    body.token_type !== "bot" ||
    typeof body.access_token !== "string" ||
    !body.access_token ||
    typeof body.app_id !== "string" ||
    !SLACK_ID.test(body.app_id) ||
    typeof body.bot_user_id !== "string" ||
    !SLACK_ID.test(body.bot_user_id) ||
    !isDynamicRecord(body.team) ||
    typeof body.team.id !== "string" ||
    !SLACK_ID.test(body.team.id)
  ) {
    return slackError(502, "slack_exchange_failed", "Slack did not accept the install.");
  }
  if (body.is_enterprise_install === true)
    return slackError(400, "slack_enterprise_install", "Connect one workspace, not a whole organization.");
  const workspace = body.team.id;
  const grant = await sealSlackWorkspaceGrant(state.key, state.nonce, {
    botToken: body.access_token,
    botUserId: body.bot_user_id,
    appId: body.app_id,
    workspaceId: workspace,
    workspaceName: typeof body.team.name === "string" ? body.team.name : workspace,
  });
  const linked = await env.DB.prepare(
    `INSERT INTO slack_workspace_routes (team_id, host_id, app_id, connected_at)
     SELECT ?, host_id, ?, ? FROM remote_hosts WHERE host_id = ? AND user_id = ?
     ON CONFLICT(team_id) DO UPDATE SET host_id = excluded.host_id, app_id = excluded.app_id,
       connected_at = MAX(excluded.connected_at, slack_workspace_routes.connected_at + 1)
     WHERE EXISTS (SELECT 1 FROM remote_hosts WHERE host_id = slack_workspace_routes.host_id AND user_id = ?)`,
  )
    .bind(workspace, body.app_id, Date.now(), state.hostId, state.uid, state.uid)
    .run();
  if (!linked.meta.changes)
    return slackError(409, "slack_workspace_taken", "Another Dani server answers this Slack workspace.");
  const params = new URLSearchParams({ nonce: state.nonce, grant });
  if (state.returnUrl)
    return new Response(null, {
      status: 303,
      headers: {
        Location: `${state.returnUrl}?${params}`,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  const link = `openbot://slack-workspace?${params.toString().replaceAll("&", "&amp;")}`;
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>Connect Slack</title><h1>Slack is ready to connect</h1><p><a href="${link}">Open Dani Dex</a> to finish the connection.</p></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      },
    },
  );
}

export async function listSlackTeams(db: D1Database, hostId: string): Promise<SlackRouteTeam[]> {
  const { results } = await db
    .prepare(
      "SELECT team_id AS id, app_id AS appId, connected_at AS linkedAt FROM slack_workspace_routes WHERE host_id = ? ORDER BY connected_at DESC LIMIT ?",
    )
    .bind(hostId, SLACK_ROUTE_TEAMS_LIMIT)
    .all<SlackRouteTeam>();
  return results;
}

async function boundedBytes(req: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(req.headers.get("content-length")) > SLACK_DELIVERY_BODY_BYTES_LIMIT || !req.body) return null;
  const reader = req.body.getReader();
  const bytes = new Uint8Array(SLACK_DELIVERY_BODY_BYTES_LIMIT);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return bytes.subarray(0, size);
      if (value.byteLength + size > bytes.byteLength) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

async function slackEvent(req: Request, env: SlackEnv, url: URL): Promise<Response> {
  const kind = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (kind !== "application/json" && kind !== "application/x-www-form-urlencoded")
    return new Response(null, { status: 415 });
  const bytes = await boundedBytes(req);
  if (!bytes) return new Response(null, { status: 413 });
  const timestamp = req.headers.get("x-slack-request-timestamp") ?? "";
  const signature = req.headers.get("x-slack-signature") ?? "";
  if (
    !/^\d{1,12}$/u.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
    !/^v0=[0-9a-f]{64}$/u.test(signature)
  )
    return new Response(null, { status: 401 });
  const prefix = encoder.encode(`v0:${timestamp}:`);
  const data = new Uint8Array(prefix.length + bytes.length);
  data.set(prefix);
  data.set(bytes, prefix.length);
  const digest = Uint8Array.from(signature.slice(3).match(/../gu) ?? [], (value) => Number.parseInt(value, 16));
  let signer: string | null = null;
  for (const entry of env.SLACK_SIGNING_SECRET?.split(",") ?? []) {
    const [id, secret] = entry.trim().split(":");
    if (
      id &&
      secret &&
      SLACK_ID.test(id) &&
      (await crypto.subtle.verify("HMAC", await hmac(secret, "verify"), digest, data))
    ) {
      signer = id;
      break;
    }
  }
  if (!signer) return new Response(null, { status: 401 });
  const raw = decoder.decode(bytes);
  const interactivity = kind !== "application/json";
  let payload: unknown;
  try {
    payload = JSON.parse(interactivity ? (new URLSearchParams(raw).get("payload") ?? "") : raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!isDynamicRecord(payload)) return new Response(null, { status: 400 });
  if (!interactivity && payload.type === "url_verification" && typeof payload.challenge === "string")
    return new Response(payload.challenge, { headers: { "Content-Type": "text/plain" } });
  if (payload.api_app_id !== signer) return new Response(null, { status: 401 });
  const authorization = Array.isArray(payload.authorizations) ? payload.authorizations[0] : null;
  const team =
    payload.team_id ??
    (isDynamicRecord(payload.team) ? payload.team.id : null) ??
    (isDynamicRecord(authorization) ? authorization.team_id : null);
  if (typeof team !== "string" || !SLACK_ID.test(team)) return new Response(null, { status: 400 });
  const route = await env.DB.prepare(
    `SELECT h.host_id, h.auth_epoch, r.connected_at FROM slack_workspace_routes r
     JOIN remote_hosts h ON h.host_id = r.host_id WHERE r.team_id = ? AND r.app_id = ?`,
  )
    .bind(team, signer)
    .first<{ host_id: string; auth_epoch: number; connected_at: number }>();
  if (!route) return new Response(null, { status: 404 });
  const host = route.host_id;
  const target = new URL("/internal/slack", url);
  target.search = new URLSearchParams({
    host,
    team,
    app: signer,
    linkedAt: String(route.connected_at),
    epoch: String(route.auth_epoch),
    kind: interactivity ? "interactivity" : "events",
  }).toString();
  const retry = req.headers.get("x-slack-retry-num");
  if (retry && /^\d{1,2}$/u.test(retry)) target.searchParams.set("retry", retry);
  const reason = req.headers.get("x-slack-retry-reason");
  if (reason && /^[a-z0-9_]{1,64}$/u.test(reason)) target.searchParams.set("reason", reason);
  return env.SIGNAL.get(env.SIGNAL.idFromName(host)).fetch(new Request(target, { method: "POST", body: bytes }));
}

export async function handleSlack(req: Request, env: SlackEnv, url: URL, uid: string | null): Promise<Response | null> {
  try {
    if (url.pathname === "/v2/slack/authorize" && req.method === "POST") return await authorize(req, env, url, uid);
    if (url.pathname === CALLBACK && req.method === "GET") return await callback(env, url);
    if (url.pathname === SLACK_EVENTS_PATH && req.method === "POST") return await slackEvent(req, env, url);
    return null;
  } catch {
    return slackUnavailable();
  }
}
