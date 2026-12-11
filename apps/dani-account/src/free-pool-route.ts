/**
 * The signed-in route Model 2 points at: POST /v1/free-pool.
 *
 * The app's loopback proxy makes this call itself, with the body it was handed
 * ({messages, model}) and the session bearer it already has. It reads `text` from
 * the answer, so that is what this returns; a completion object never leaves here.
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
  readonly DB: D1Database;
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
      .first<{ used: number }>();
    return row?.used ?? null;
  } catch {
    // The counter is a guard, not a gate: a database hiccup must not break Model 2.
    return null;
  }
}

/** The words of a pooled completion, whether it came back as a message or as text. */
export function textOfCompletion(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null;
  const choices = (value as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0] as { message?: { content?: unknown }; text?: unknown };
  const content = first?.message?.content ?? first?.text;
  if (typeof content !== "string") return null;
  return content.trim().length > 0 ? content : null;
}

export interface FreePoolDeps {
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  /** A caller-supplied cooldown table, so one request's failures cannot leak into another's. */
  readonly cooldowns?: Map<string, number>;
}

/**
 * POST /v1/free-pool. The body is the proxy's {messages, model}; the answer is
 * {text, model}, and a failure is an error the proxy can show without naming a route.
 */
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
  if (!turns) return apiError(400, "invalid_messages", "Send up to 48 short chat turns that end with a user message.");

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

  // The proxy sends no stream flag and reads one string back, so the pool always
  // answers in one piece here even though the engine can stream.
  const run = await runPool(
    {
      members,
      body: { ...(body as Record<string, unknown>), messages: turns.messages, stream: false },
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
  const text = textOfCompletion(completion);
  if (!text) return apiError(502, "free_pool_empty", "Dani Model 2 could not answer just now.");
  return json({ text, model: DANI_FREE_MODEL });
}
