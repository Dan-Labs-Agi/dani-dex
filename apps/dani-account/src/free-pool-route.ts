/**
 * The signed-in route Model 2 points at: POST /v1/free-pool/chat/completions.
 *
 * A request needs a session, as the phone app's free chat already does. Each user
 * gets a daily allowance so one client cannot spend the whole pool, and the pool
 * itself keeps every free.ai key in Worker secrets.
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

export async function freePoolRoute(
  req: Request,
  env: FreePoolEnv,
  userId: string,
  json: (body: unknown, status?: number) => Response,
  apiError: (status: number, code: string, message: string) => Response,
): Promise<Response> {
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

  const members = poolMembers(env);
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

  const { messages, stream } = turns;
  const run = await runPool(
    {
      members,
      body: { ...(body as Record<string, unknown>), messages },
      stream,
      cooldowns,
    },
    json,
  );
  return run.response;
}

/** What the picker and the app read to know Model 2 is up, without naming a route. */
export function freePoolCatalog(env: FreePoolEnv): unknown {
  const readiness = poolReadiness(env);
  return {
    object: "list",
    data: [
      {
        id: DANI_FREE_MODEL,
        object: "model",
        owned_by: "dani",
        name: "Dani Model 2",
        free: true,
      },
    ],
    routes_ready: readiness.routes > 0,
  };
}
