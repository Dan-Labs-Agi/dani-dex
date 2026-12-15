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

const DEFAULT_DAILY_CAP = 300;
const DEFAULT_POOL_ORDER = "freeai-1,freeai-2,freeai-3,freeai-4,freeai-5";

const cooldowns = new Map<string, number>();

function capFor(env: FreePoolEnv): number {
  const configured = Number(env.FREE_POOL_DAILY_CAP ?? "");
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_DAILY_CAP;
}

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
    return null;
  }
}

/**
 * What the proxy gets back. A model that answers with an action instead of words carries its tool calls
 * and no text at all, and that is a real answer: dropping it here is what turned it into a 502.
 */
function replyOfCompletion(value: unknown): { text: string; toolCalls: unknown[] | null } | null {
  if (typeof value !== "object" || value === null || !("choices" in value) || !Array.isArray(value.choices))
    return null;
  const first = value.choices[0];
  if (typeof first !== "object" || first === null) return null;
  const message = "message" in first ? first.message : null;
  const messageText = typeof message === "object" && message !== null && "content" in message ? message.content : null;
  const content = messageText ?? ("text" in first ? first.text : null);
  const text = typeof content === "string" ? content : "";
  const calls = typeof message === "object" && message !== null && "tool_calls" in message ? message.tool_calls : null;
  const toolCalls = Array.isArray(calls) && calls.length > 0 ? calls : null;
  if (toolCalls) return { text, toolCalls };
  return text.trim().length > 0 ? { text, toolCalls: null } : null;
}

export interface FreePoolDeps {
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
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
  if (!turns) return apiError(400, "invalid_messages", "Send up to 48 short chat turns that end with a user message.");

  const members = rankMembers(poolMembers({ ...env, FREE_POOL_ORDER: env.FREE_POOL_ORDER ?? DEFAULT_POOL_ORDER }));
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
      body: { ...turns, stream: false },
      stream: false,
      cooldowns: deps.cooldowns ?? cooldowns,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    },
    json,
  );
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
  if (reply.toolCalls)
    return json({ text: reply.text, model: DANI_FREE_MODEL, finish_reason: "tool_calls", tool_calls: reply.toolCalls });
  return json({ text: reply.text, model: DANI_FREE_MODEL });
}
