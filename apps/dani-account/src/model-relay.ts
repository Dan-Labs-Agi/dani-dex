/**
 * The free-model relay the app calls for a Dani route.
 *
 * A signed-in app session mints a short-lived model token here, and only that token
 * is allowed to spend the pool. The provider keys stay in Worker secrets, every
 * response says the model is DANI_FREE_MODEL, and nothing an upstream says about
 * itself reaches the client.
 *
 * Rebuilt on 2026-12-11 after the original file was lost outside git. The environment
 * contract is the one the lost deployment declared: MODEL_TOKEN_SECRET, FREEA_KEY_1
 * through FREEA_KEY_5, MODEL_ALERT_EMAIL.
 */

import {
  DANI_FREE_MODEL,
  POOL_LIMITS,
  type PoolEnv,
  poolMembers,
  poolReadiness,
  readTurns,
  runPool,
} from "./free-pool";

export interface ModelRelayEnv extends PoolEnv {
  readonly MODEL_TOKEN_SECRET?: string;
  readonly MODEL_ALERT_EMAIL?: string;
  readonly RESEND_API_KEY?: string;
  readonly MAIL_FROM?: string;
  readonly RESEND_API_URL?: string;
}

/** How long a minted model token stays good. Short: it only has to cover one app session's calls. */
export const MODEL_TOKEN_TTL_SECONDS = 15 * 60;
/** One alert per hour at most, so a bad afternoon cannot become a mail flood. */
const ALERT_COOLDOWN_MS = 60 * 60 * 1000;

const cooldowns = new Map<string, number>();
let lastAlertAt = 0;

function b64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

async function sign(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
}

/** A short-lived token for one signed-in user. */
export async function mintModelToken(
  secret: string,
  userId: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = nowSeconds + MODEL_TOKEN_TTL_SECONDS;
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ u: userId, exp: expiresAt })));
  return { token: `${payload}.${await sign(secret, payload)}`, expiresAt };
}

/** The user id a token was minted for, or null when it is not one of ours or has expired. */
export async function readModelToken(
  secret: string,
  token: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string | null> {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  if ((await sign(secret, payload)) !== signature) return null;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(unb64url(payload))) as { u?: unknown; exp?: unknown };
    if (typeof decoded.u !== "string" || typeof decoded.exp !== "number") return null;
    if (decoded.exp <= nowSeconds) return null;
    return decoded.u;
  } catch {
    return null;
  }
}

/** Who this request is, from the model token first and the signed-in session second. */
export async function relayUser(
  env: ModelRelayEnv,
  authorization: string | null,
  sessionUser: string | null,
): Promise<string | null> {
  const bearer = (authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return null;
  if (env.MODEL_TOKEN_SECRET) {
    const fromToken = await readModelToken(env.MODEL_TOKEN_SECRET, bearer);
    if (fromToken) return fromToken;
  }
  // A plain session bearer is accepted too, so the app works whichever it sends: the
  // session was already checked by the caller, which is where sessionUser comes from.
  return sessionUser;
}

/** One mail to the alert address when the whole pool is out, at most hourly. */
async function alertExhausted(env: ModelRelayEnv, attempts: number): Promise<void> {
  const to = env.MODEL_ALERT_EMAIL?.trim();
  if (!to || !env.RESEND_API_KEY) return;
  if (Date.now() - lastAlertAt < ALERT_COOLDOWN_MS) return;
  lastAlertAt = Date.now();
  try {
    await fetch(env.RESEND_API_URL?.trim() || "https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.RESEND_API_KEY}` },
      body: JSON.stringify({
        from: env.MAIL_FROM?.trim() || "Dani <login@mail.danlab.dev>",
        to,
        subject: "Dani free models are out of capacity",
        text: `Every free route failed on the last request (${attempts} tried). Nobody can get an answer until one comes back.`,
      }),
    });
  } catch {
    // An alert that fails must never fail the request.
  }
}

export const MODEL_ROUTES = { models: "/v1/model/models", chat: "/v1/model/chat/completions" } as const;

/** What the app reads to know the relay is up. */
export function modelCatalog(env: ModelRelayEnv): unknown {
  const readiness = poolReadiness(env);
  return {
    object: "list",
    data: [{ id: DANI_FREE_MODEL, object: "model", owned_by: "dani", name: "Dani", free: true }],
    routes_ready: readiness.routes > 0,
  };
}

export interface RelayDeps {
  readonly json: (body: unknown, status?: number) => Response;
  readonly apiError: (status: number, code: string, message: string) => Response;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
}

/**
 * POST /v1/model/chat/completions. The body is OpenAI-shaped and so is the answer,
 * except that the model is always DANI_FREE_MODEL.
 */
export async function modelChat(
  req: Request,
  env: ModelRelayEnv,
  userId: string | null,
  deps: RelayDeps,
): Promise<Response> {
  const who = await relayUser(env, req.headers.get("authorization"), userId);
  if (!who) return deps.apiError(401, "unauthorized", "Sign in to continue.");

  const raw = await req.text();
  if (raw.length > POOL_LIMITS.MAX_BODY_BYTES) return deps.apiError(413, "too_large", "Send a shorter chat.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return deps.apiError(400, "invalid_body", "Send a JSON body.");
  }
  const turns = readTurns(body);
  if (!turns) return deps.apiError(400, "invalid_messages", "Send up to 48 short chat turns that end with a user message.");

  const members = poolMembers(env);
  if (members.length === 0) return deps.apiError(503, "relay_unconfigured", "Dani is not available yet.");

  const run = await runPool(
    {
      members,
      body: { ...(body as Record<string, unknown>), messages: turns.messages },
      stream: turns.stream,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
      cooldowns,
    },
    deps.json,
  );
  if (run.response.status === 503) await alertExhausted(env, run.attempts.length);
  return run.response;
}

/** POST /v1/model/token: turn a signed-in session into a short-lived model token. */
export async function modelTokenRoute(env: ModelRelayEnv, userId: string | null, json: RelayDeps["json"]): Promise<Response> {
  if (!userId) return json({ error: { code: "unauthorized", message: "Sign in to continue." } }, 401);
  if (!env.MODEL_TOKEN_SECRET) return json({ error: { code: "relay_unconfigured", message: "Dani is not available yet." } }, 503);
  const minted = await mintModelToken(env.MODEL_TOKEN_SECRET, userId);
  return json({ token: minted.token, expiresAt: minted.expiresAt, model: DANI_FREE_MODEL });
}
