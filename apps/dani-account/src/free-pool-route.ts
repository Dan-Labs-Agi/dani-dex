/**
 * The signed-in route Model 2 points at: POST /v1/free-pool.
 *
 * Each user gets a daily allowance so one client cannot spend the whole pool, and
 * the pool itself keeps every free.ai key in Worker secrets.
 */

import {
  DANI_FREE_MODEL,
  POOL_LIMITS,
  type PoolEnv,
  poolMembers,
  rankMembers,
  readTurns,
  recordLatency,
  runPool,
} from "./free-pool";

export interface FreePoolEnv extends PoolEnv {
  readonly DB: {
    prepare(query: string): { bind(day: string, userId: string): { first(): Promise<unknown> } };
  };
  readonly FREE_POOL_DAILY_CAP?: string;
}

/** The daily allowance one account gets on Model 2. */
export const DEFAULT_DAILY_CAP = 300;

/** Cooldowns outlive one request inside a Worker isolate, so a dead route is not retried on every call. */
const cooldowns = new Map<string, number>();

function capFor(env: FreePoolEnv): number {
  const configured = Number(env.FREE_POOL_DAILY_CAP ?? "");
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_DAILY_CAP;
}

/** Today's count for this user, incremented before the request is served. */
async function spendOne(env: FreePoolEnv, userId: string): Promise<number | null> {
  const day = new Date().toISOString().slice(0, 10);
  try {
    const row = await env.DB.prepare(
      "INSERT INTO free_pool_usage (day,user_id,used) VALUES (?,?,1) ON CONFLICT(day,user_id) DO UPDATE SET used=used+1 RETURNING used",
    )
      .bind(day, userId)
      .first();
    return typeof row === "object" && row !== null && "used" in row && typeof row.used === "number" ? row.used : null;
  } catch {
    // The counter is a guard, not a gate: a database hiccup must not break Model 2.
    return null;
  }
}

function isArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function replyOfCompletion(value: unknown) {
  if (typeof value !== "object" || value === null || !("choices" in value) || !isArray(value.choices)) {
    return null;
  }
  const first = value.choices[0];
  if (typeof first !== "object" || first === null) return null;
  const message = "message" in first && typeof first.message === "object" ? first.message : null;
  const content = message && "content" in message ? message.content : null;
  const candidate = content ?? ("text" in first ? first.text : null);
  const text = typeof candidate === "string" && candidate.trim() ? candidate : "";
  const calls = message && "tool_calls" in message ? message.tool_calls : null;
  if (isArray(calls) && calls.length > 0) {
    return { text, model: DANI_FREE_MODEL, finish_reason: "tool_calls", tool_calls: calls };
  }
  return text ? { text, model: DANI_FREE_MODEL } : null;
}

export interface FreePoolDeps {
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  /** A caller-supplied cooldown table, so one request's failures cannot leak into another's. */
  readonly cooldowns?: Map<string, number>;
}

export async function freePoolRoute(
  req: Request,
  env: FreePoolEnv,
  userId: string | null,
  json: (body: unknown, status?: number) => Response,
  apiError: (status: number, code: string, message: string) => Response,
  deps: FreePoolDeps = {},
): Promise<Response> {
  if (!userId) return apiError(401, "unauthorized", "Sign in to continue.");

  const raw = await req.text();
  if (raw.length > POOL_LIMITS.MAX_BODY_BYTES) return apiError(413, "too_large", "Send a shorter chat.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return apiError(400, "invalid_body", "Send a JSON body.");
  }
  const turns = readTurns(body);
  if (!turns || typeof body !== "object" || body === null) {
    return apiError(400, "invalid_messages", "Send up to 48 short chat turns that end with a user message.");
  }

  const members = rankMembers(poolMembers(env));
  if (members.length === 0) return apiError(503, "free_pool_unconfigured", "Dani Model 2 is not available yet.");

  const used = await spendOne(env, userId);
  const cap = capFor(env);
  if (used !== null && used > cap) {
    return json(
      {
        error: {
          code: "free_pool_daily_cap",
          message: "Dani Model 2 has used today's free allowance. It resets tomorrow.",
        },
      },
      429,
    );
  }

  const run = await runPool(
    {
      members,
      body: { ...body, messages: turns.messages, stream: false },
      stream: false,
      cooldowns: deps.cooldowns ?? cooldowns,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    },
    json,
  );
  // Feed what the pool just measured back into the order, so the next request starts
  // from the route that has been answering fastest rather than a hardcoded head.
  for (const attempt of run.attempts) {
    if (attempt.outcome === "answered") recordLatency(attempt.memberId, attempt.ms);
  }
  if (run.response.status !== 200) return run.response;

  let completion: unknown;
  try {
    completion = await run.response.json();
  } catch {
    return apiError(502, "free_pool_empty", "Dani Model 2 could not answer just now.");
  }
  const reply = replyOfCompletion(completion);
  if (!reply) return apiError(502, "free_pool_empty", "Dani Model 2 could not answer just now.");
  return json(reply);
}
