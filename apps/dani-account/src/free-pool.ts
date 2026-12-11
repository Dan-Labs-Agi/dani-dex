/**
 * Model 2: the cloud fallback pool behind the "Dani Model 2" row.
 *
 * One request walks an ordered list of free routes until one answers. A route is
 * abandoned for the next when it is rate limited, out of quota, dead, slow, or
 * answers with nothing. A route that is the caller's fault (a bad request) is not
 * retried anywhere, because every route would reject it the same way.
 *
 * No route name reaches a client: every response says the model is DANI_FREE_MODEL,
 * and the upstream model, fingerprint, billing and reasoning fields are stripped.
 * The keys live in Worker secrets and are never logged, echoed, or put in a body.
 */

/** What every client-visible response calls the model. */
export const DANI_FREE_MODEL = "dani-free";

/** The most a single request may wait for the whole pool before giving up. */
const TOTAL_BUDGET_MS = 90_000;
/** How long one route gets to send its first byte before the next route is tried. */
const FIRST_BYTE_TIMEOUT_MS = 20_000;
/** How long one route gets to finish once it has started answering. */
const ATTEMPT_TIMEOUT_MS = 120_000;
/** A body larger than this is refused before it reaches a route. */
const MAX_BODY_BYTES = 200_000;
/** How many turns a pooled request may carry. */
const MAX_MESSAGES = 48;
const MAX_CHARS = 60_000;

/**
 * How long a route stays out of rotation after each kind of failure. A rate limit
 * clears in a minute; an account that is gone stays out for the life of the isolate,
 * which is long enough that the next request does not walk into it again.
 */
export const COOLDOWN_MS = {
  rate: 60_000,
  quota: 10 * 60_000,
  auth: 60 * 60_000,
  server: 30_000,
  network: 15_000,
  empty: 30_000,
} as const;

export type CooldownKind = keyof typeof COOLDOWN_MS;

/** One free route: an OpenAI-compatible URL, an optional key, and the model it serves. */
export interface PoolMember {
  /** Stable id for logs and cooldown state. Never sent to a client. */
  readonly id: string;
  readonly url: string;
  readonly apiKey: string | null;
  readonly model: string;
}

export interface PoolEnv {
  /** The relay's own names, read off the deployment that first carried it. Preferred. */
  readonly FREEA_KEY_1?: string;
  readonly FREEA_KEY_2?: string;
  readonly FREEA_KEY_3?: string;
  readonly FREEA_KEY_4?: string;
  readonly FREEA_KEY_5?: string;
  /** The names the pool was first deployed under. Kept as a fallback until they are removed. */
  readonly FREEAI_KEY_1?: string;
  readonly FREEAI_KEY_2?: string;
  readonly FREEAI_KEY_3?: string;
  readonly FREEAI_KEY_4?: string;
  readonly FREEAI_KEY_5?: string;
  readonly FREEA_URL?: string;
  readonly FREEAI_URL?: string;
  readonly FREEA_MODEL?: string;
  readonly FREEAI_MODEL?: string;
  readonly FREE_POOL_ORDER?: string;
}

/** One of the five free.ai keys, trimmed, or undefined when the environment has none. */
function keyOf(env: PoolEnv, account: number): string | undefined {
  const relayNames = [env.FREEA_KEY_1, env.FREEA_KEY_2, env.FREEA_KEY_3, env.FREEA_KEY_4, env.FREEA_KEY_5];
  const poolNames = [env.FREEAI_KEY_1, env.FREEAI_KEY_2, env.FREEAI_KEY_3, env.FREEAI_KEY_4, env.FREEAI_KEY_5];
  const trimmed = (relayNames[account - 1] ?? poolNames[account - 1])?.trim();
  return trimmed ? trimmed : undefined;
}

/** Where the free coding route lives and what it calls its own default model. */
const FREEAI_URL = "https://www.freeai.com/api/v1/chat/completions";
const FREEAI_MODEL = "auto/coding:free";
/** The gateway the phone app's free chat already uses; it takes no key. */
const GATEWAY_URL = "https://api.kilo.ai/api/gateway/chat/completions";
const GATEWAY_MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3.5-lightning:free",
  "openrouter/free",
] as const;
/** How many free.ai accounts the pool reads from the environment. */
const FREEAI_ACCOUNTS = 5;

/** What each member has actually been costing us, smoothed, kept per Worker isolate. */
const observedLatency = new Map<string, number>();

/** Fold one answered call into a member's measured latency: half the old value, half the new. */
export function recordLatency(memberId: string, ms: number, table: Map<string, number> = observedLatency): void {
  const previous = table.get(memberId);
  table.set(memberId, previous === undefined ? ms : Math.round(previous / 2 + ms / 2));
}

/**
 * The configured order, corrected by what has been measured.
 *
 * Members nobody has timed yet keep their configured place ahead of timed ones: a
 * route the pool has never seen answer should not be demoted by one it happened to
 * time, and this way the first request after a cold start still follows the operator's
 * order. Once a member has been timed, the timed ones go in measured order, fastest
 * first, which is what stops a 21-second head from staying at the head.
 */
export function rankMembers(
  members: readonly PoolMember[],
  table: Map<string, number> = observedLatency,
): PoolMember[] {
  const timed = members.filter((member) => table.has(member.id));
  const untimed = members.filter((member) => !table.has(member.id));
  timed.sort((a, b) => (table.get(a.id) ?? 0) - (table.get(b.id) ?? 0));
  return [...untimed, ...timed];
}

/**
 * The pool, in the order it is tried. The gateway goes first so a demo never depends
 * on a free.ai account staying alive; the five free.ai accounts follow it and are
 * what carries the traffic when the gateway is busy. FREE_POOL_ORDER overrides the
 * order with comma-separated member ids, e.g. "freeai-1,freeai-2,kilo-1".
 *
 * Why the order is worth a comment: the gateway's first answer was measured at 21.0s
 * against 1.4-1.9s for a free.ai account, so a pool led by the gateway puts twenty
 * seconds in front of every call, and every call after it inherits that head. That is
 * why production sets FREE_POOL_ORDER=freeai-1,freeai-2,freeai-3,freeai-4,freeai-5 and
 * keeps the gateway out of the list. Do not reorder that variable casually.
 *
 * A hardcoded order cannot stay right, so rankMembers() below corrects it with what
 * the pool has actually measured. Reordering the variable is then a starting point,
 * not the final word.
 */
export function poolMembers(env: PoolEnv): PoolMember[] {
  const gateway: PoolMember[] = GATEWAY_MODELS.map((model, index) => ({
    id: `kilo-${index + 1}`,
    url: GATEWAY_URL,
    apiKey: null,
    model,
  }));
  const freeai: PoolMember[] = [];
  for (let account = 1; account <= FREEAI_ACCOUNTS; account += 1) {
    const apiKey = keyOf(env, account);
    if (!apiKey) continue;
    freeai.push({
      id: `freeai-${account}`,
      url: env.FREEA_URL?.trim() || env.FREEAI_URL?.trim() || FREEAI_URL,
      apiKey,
      model: env.FREEA_MODEL?.trim() || env.FREEAI_MODEL?.trim() || FREEAI_MODEL,
    });
  }
  const members = [...gateway, ...freeai];
  const order = (env.FREE_POOL_ORDER ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (order.length === 0) return members;
  const ranked = order.flatMap((id) => members.filter((member) => member.id === id));
  const rest = members.filter((member) => !order.includes(member.id));
  return [...ranked, ...rest];
}

/** Which free.ai accounts the environment actually carries, for the readiness line. */
export function poolReadiness(env: PoolEnv): { routes: number; freeaiAccounts: number } {
  const members = poolMembers(env);
  return {
    routes: members.length,
    freeaiAccounts: members.filter((member) => member.id.startsWith("freeai-")).length,
  };
}

type AdvanceKind = CooldownKind | "aborted" | "client";

/** Why one route was left for the next. */
export interface PoolAttempt {
  readonly memberId: string;
  readonly outcome: "answered" | "skipped" | "failed" | "stopped";
  readonly reason?: AdvanceKind | "cooling";
  readonly status?: number;
  readonly ms: number;
}

export interface PoolRun {
  readonly response: Response;
  readonly attempts: PoolAttempt[];
}

export interface PoolInput {
  readonly members: readonly PoolMember[];
  /** The client's OpenAI-compatible body; model and stream are set here, not trusted from the client. */
  readonly body: Record<string, unknown>;
  readonly stream: boolean;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  /** Where cooldown state lives, so a Worker isolate can keep one map across requests. */
  readonly cooldowns?: Map<string, number>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(message: unknown): string {
  if (!isRecord(message)) return "";
  const content = message.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : ""))
      .join("");
  }
  return "";
}

/** Whether a reply carried anything a client can show. Works for a whole completion and for one streamed chunk. */
export function replyHasContent(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const choices = value.choices;
  if (!Array.isArray(choices) || choices.length === 0) return false;
  const first = choices[0];
  if (!isRecord(first)) return false;
  const carrier = isRecord(first.message) ? first.message : isRecord(first.delta) ? first.delta : undefined;
  if (!carrier) return false;
  if (textOf(carrier).trim().length > 0) return true;
  const toolCalls = carrier.tool_calls;
  return Array.isArray(toolCalls) && toolCalls.length > 0;
}

/** Which kind of failure a status is, or null when the caller should see it instead. */
export function advanceKind(status: number): CooldownKind | "client" | null {
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "quota";
  if (status === 429) return "rate";
  if (status >= 500) return "server";
  if (status >= 400) return "client";
  return null;
}

/**
 * Strip everything that names an upstream: the model, the fingerprint, billing,
 * request ids, reasoning blobs and the provider's own cost breakdown.
 */
export function sanitizeCompletion(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const {
    system_fingerprint: _fingerprint,
    billing: _billing,
    request_id: _request,
    provider: _provider,
    ...rest
  } = value;
  const cleaned: Record<string, unknown> = { ...rest, model: DANI_FREE_MODEL };
  if (isRecord(cleaned.usage)) {
    const { cost: _cost, cost_details: _costDetails, ...usage } = cleaned.usage;
    cleaned.usage = usage;
  }
  if (Array.isArray(cleaned.choices)) {
    cleaned.choices = cleaned.choices.map((choice) => {
      if (!isRecord(choice) || !isRecord(choice.message)) return choice;
      const { reasoning_details: _reasoning, ...message } = choice.message;
      const { provider: _choiceProvider, ...choiceRest } = choice;
      return { ...choiceRest, message };
    });
  }
  return cleaned;
}

/** The same strip, for one server-sent chunk. */
export function sanitizeChunk(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const {
    system_fingerprint: _fingerprint,
    billing: _billing,
    request_id: _request,
    provider: _provider,
    ...rest
  } = value;
  const cleaned: Record<string, unknown> = { ...rest, model: DANI_FREE_MODEL };
  if (Array.isArray(cleaned.choices)) {
    cleaned.choices = cleaned.choices.map((choice) => {
      if (!isRecord(choice) || !isRecord(choice.delta)) return choice;
      const { reasoning_details: _reasoning, ...delta } = choice.delta;
      const { provider: _choiceProvider, ...choiceRest } = choice;
      return { ...choiceRest, delta };
    });
  }
  return cleaned;
}

/**
 * The smallest completion budget a pooled request may ask for.
 *
 * A reasoning route spends its budget thinking first, so a small max_tokens comes back
 * as a 200 with nothing in it and the pool has to start over on the next route. That is
 * the one case where a floor is the fix rather than a retry. Keep it: it is not redundant.
 */
export const MIN_COMPLETION_TOKENS = 512;

/** The client's body, with the model and stream we choose and nothing else of the upstream's. */
function upstreamBody(body: Record<string, unknown>, member: PoolMember, stream: boolean): string {
  const { model: _model, stream: _stream, ...rest } = body;
  const asked = typeof rest.max_tokens === "number" ? rest.max_tokens : 0;
  const completion = typeof rest.max_completion_tokens === "number" ? rest.max_completion_tokens : 0;
  if (asked > 0 && asked < MIN_COMPLETION_TOKENS) rest.max_tokens = MIN_COMPLETION_TOKENS;
  if (completion > 0 && completion < MIN_COMPLETION_TOKENS) rest.max_completion_tokens = MIN_COMPLETION_TOKENS;
  return JSON.stringify({ ...rest, model: member.model, stream });
}

function upstreamHeaders(member: PoolMember): HeadersInit {
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
  if (member.apiKey) headers.authorization = `Bearer ${member.apiKey}`;
  return headers;
}

const encoder = new TextEncoder();

/** One server-sent line, rewritten so the client never learns which route answered. */
function rewriteLine(line: string): string {
  if (!line.startsWith("data:")) return line;
  const payload = line.slice(5).trim();
  if (payload === "" || payload === "[DONE]") return line;
  try {
    return `data: ${JSON.stringify(sanitizeChunk(JSON.parse(payload)))}`;
  } catch {
    return "data: {}";
  }
}

interface StreamedAnswer {
  /** The chunks read before the first one that carried content, already rewritten. */
  readonly ready: string[];
  /** The rest of the stream, rewritten as it arrives. */
  readonly rest: ReadableStream<Uint8Array>;
  readonly modelSeen: string | null;
}

/**
 * Read an upstream stream only far enough to know it is going to say something.
 * Returns null when the stream ended, errored, or produced no content: the caller
 * then moves to the next route and the client has seen nothing.
 */
async function openStream(
  response: Response,
  timeoutMs: number,
): Promise<StreamedAnswer | null> {
  const body = response.body;
  if (!body) return null;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const ready: string[] = [];
  let carry = "";
  let modelSeen: string | null = null;
  const deadline = Date.now() + timeoutMs;

  const nextLine = async (): Promise<string | null> => {
    while (true) {
      const index = carry.indexOf("\n");
      if (index >= 0) {
        const line = carry.slice(0, index + 1);
        carry = carry.slice(index + 1);
        return line;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) return null;
      const chunk = await Promise.race([
        reader.read(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), remaining)),
      ]);
      if (chunk === null) return null;
      if (chunk.done) {
        const tail = carry;
        carry = "";
        return tail || null;
      }
      carry += decoder.decode(chunk.value, { stream: true });
    }
  };

  let committed = false;
  while (!committed) {
    const line = await nextLine();
    if (line === null) {
      reader.cancel().catch(() => undefined);
      return null;
    }
    if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      if (payload && payload !== "[DONE]") {
        try {
          const parsed: unknown = JSON.parse(payload);
          if (isRecord(parsed) && typeof parsed.model === "string") modelSeen = parsed.model;
          if (replyHasContent(parsed)) committed = true;
        } catch {
          // A keep-alive or a comment line; keep reading.
        }
      }
    }
    ready.push(rewriteLine(line));
  }

  const rest = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const line = await nextLine();
      if (line === null) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(rewriteLine(line)));
    },
    cancel() {
      reader.cancel().catch(() => undefined);
    },
  });
  return { ready, rest, modelSeen };
}

/** The one error a client ever sees when no route could answer. */
export function poolExhausted(json: (body: unknown, status?: number) => Response): Response {
  return json(
    {
      error: {
        code: "free_pool_busy",
        message: "Dani Model 2 is busy right now. Try again in a minute.",
      },
    },
    503,
  );
}

/** A refusal that belongs to the caller, passed through without naming a route. */
export function poolRejected(message: string, json: (body: unknown, status?: number) => Response): Response {
  return json({ error: { code: "invalid_request", message } }, 400);
}

/**
 * Run one request through the pool. The first route that answers with content wins;
 * every route before it is left with a recorded reason and a cooldown.
 */
export async function runPool(input: PoolInput, json: (body: unknown, status?: number) => Response): Promise<PoolRun> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const now = input.now ?? Date.now;
  const cooldowns = input.cooldowns ?? new Map<string, number>();
  const attempts: PoolAttempt[] = [];
  const deadline = now() + TOTAL_BUDGET_MS;

  for (const member of input.members) {
    const cooling = cooldowns.get(member.id) ?? 0;
    if (cooling > now()) {
      attempts.push({ memberId: member.id, outcome: "skipped", reason: "cooling", ms: 0 });
      continue;
    }
    if (now() >= deadline) break;

    const started = now();
    const budget = Math.min(ATTEMPT_TIMEOUT_MS, deadline - started);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(FIRST_BYTE_TIMEOUT_MS, budget));
    let response: Response;
    try {
      response = await fetchImpl(member.url, {
        method: "POST",
        headers: upstreamHeaders(member),
        body: upstreamBody(input.body, member, input.stream),
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timer);
      cooldowns.set(member.id, now() + COOLDOWN_MS.network);
      attempts.push({ memberId: member.id, outcome: "failed", reason: "network", ms: now() - started });
      continue;
    }
    clearTimeout(timer);

    if (!response.ok) {
      const kind = advanceKind(response.status);
      response.body?.cancel().catch(() => undefined);
      if (kind === "client") {
        attempts.push({ memberId: member.id, outcome: "stopped", reason: "client", status: response.status, ms: now() - started });
        return { response: poolRejected("That request could not be sent to the free models.", json), attempts };
      }
      if (kind) cooldowns.set(member.id, now() + COOLDOWN_MS[kind]);
      attempts.push({
        memberId: member.id,
        outcome: "failed",
        reason: kind ?? "server",
        status: response.status,
        ms: now() - started,
      });
      continue;
    }

    if (!input.stream) {
      let value: unknown;
      try {
        value = await response.json();
      } catch {
        cooldowns.set(member.id, now() + COOLDOWN_MS.empty);
        attempts.push({ memberId: member.id, outcome: "failed", reason: "empty", status: response.status, ms: now() - started });
        continue;
      }
      if (!replyHasContent(value)) {
        cooldowns.set(member.id, now() + COOLDOWN_MS.empty);
        attempts.push({ memberId: member.id, outcome: "failed", reason: "empty", status: response.status, ms: now() - started });
        continue;
      }
      attempts.push({ memberId: member.id, outcome: "answered", status: response.status, ms: now() - started });
      return {
        response: new Response(JSON.stringify(sanitizeCompletion(value)), {
          status: 200,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        }),
        attempts,
      };
    }

    const streamed = await openStream(response, Math.min(FIRST_BYTE_TIMEOUT_MS + 5_000, budget));
    if (!streamed) {
      cooldowns.set(member.id, now() + COOLDOWN_MS.empty);
      attempts.push({ memberId: member.id, outcome: "failed", reason: "empty", status: response.status, ms: now() - started });
      continue;
    }
    attempts.push({ memberId: member.id, outcome: "answered", status: response.status, ms: now() - started });
    const ready = streamed.ready.join("");
    const tail = streamed.rest.getReader();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(ready));
      },
      async pull(controller) {
        const chunk = await tail.read();
        if (chunk.done) controller.close();
        else controller.enqueue(chunk.value);
      },
      cancel(reason) {
        tail.cancel(reason).catch(() => undefined);
      },
    });
    return {
      response: new Response(body, {
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-store",
          "x-accel-buffering": "no",
        },
      }),
      attempts,
    };
  }

  return { response: poolExhausted(json), attempts };
}

/** The turns a pooled request may carry, or null when the body is not one we serve. */
export function readTurns(body: unknown): { messages: unknown[]; stream: boolean } | null {
  if (!isRecord(body)) return null;
  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) return null;
  let chars = 0;
  for (const message of messages) {
    if (!isRecord(message)) return null;
    const role = message.role;
    if (role !== "user" && role !== "assistant" && role !== "system" && role !== "tool" && role !== "developer") {
      return null;
    }
    const text = textOf(message);
    chars += text.length;
    // An agent turn carries its work in tool_calls, and a tool result carries none of its own words.
    const carriesWork = Array.isArray(message.tool_calls) || typeof message.tool_call_id === "string";
    if (text.trim().length === 0 && !carriesWork) return null;
  }
  if (chars > MAX_CHARS) return null;
  return { messages, stream: body.stream === true };
}

export const POOL_LIMITS = { MAX_BODY_BYTES, MAX_MESSAGES, MAX_CHARS, TOTAL_BUDGET_MS, FIRST_BYTE_TIMEOUT_MS } as const;
