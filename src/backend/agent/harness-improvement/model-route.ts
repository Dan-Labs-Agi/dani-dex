/**
 * The model route the loop calls.
 *
 * Free routes only: no key, no paid dependency. The default is the public
 * Pollinations OpenAI-compatible endpoint. Any other OpenAI-compatible free
 * endpoint can be pointed at with DANI_HARNESS_FREE_URL / DANI_HARNESS_FREE_MODEL.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompleteOptions {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface ModelRoute {
  readonly name: string;
  readonly model: string;
  complete(messages: readonly ChatMessage[], options?: CompleteOptions): Promise<string>;
}

const DEFAULT_URL = "https://text.pollinations.ai/openai";
const DEFAULT_MODEL = "openai";
const RETRY_DELAYS_MS = [1_000, 3_000, 8_000];

export class RouteBudgetExhausted extends Error {
  constructor(readonly limit: number) {
    super(`the route budget of ${limit} calls is used up`);
    this.name = "RouteBudgetExhausted";
  }
}

/**
 * Counts calls and stops at a limit, so a free route with a daily cap cannot be
 * drained by one long run. The loop reports what it covered instead.
 */
export function budgetRoute(inner: ModelRoute, limit: number): ModelRoute {
  let calls = 0;
  return {
    name: `${inner.name}+budget`,
    model: inner.model,
    complete(messages, options) {
      if (calls >= limit) return Promise.reject(new RouteBudgetExhausted(limit));
      calls += 1;
      return inner.complete(messages, options);
    },
  };
}

export function freeRoute(overrides: { url?: string; model?: string } = {}): ModelRoute {
  const url = overrides.url ?? process.env.DANI_HARNESS_FREE_URL ?? DEFAULT_URL;
  const model = overrides.model ?? process.env.DANI_HARNESS_FREE_MODEL ?? DEFAULT_MODEL;
  return {
    name: `free:${new URL(url).host}`,
    model,
    async complete(messages, options = {}) {
      const body = JSON.stringify({
        model,
        messages,
        temperature: options.temperature ?? 0,
        max_tokens: options.maxTokens ?? 700,
      });
      let lastError: unknown = null;
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
        try {
          const response = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body,
            signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
          });
          if (!response.ok) throw new Error(`route returned ${response.status}`);
          const payload: unknown = await response.json();
          const text = readContent(payload);
          if (text === null) throw new Error("route returned no message content");
          return text;
        } catch (error) {
          lastError = error;
          const delay = RETRY_DELAYS_MS[attempt];
          if (delay === undefined) break;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
      throw new Error(`free route failed: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
    },
  };
}

/** Reads an OpenAI-shaped chat completion, tolerating a plain text body. */
export function readContent(payload: unknown): string | null {
  if (typeof payload === "string") return payload;
  if (typeof payload !== "object" || payload === null) return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0] as { message?: { content?: unknown } };
  const content = first.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "object" && part !== null && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : ""))
      .join("");
  }
  return null;
}
