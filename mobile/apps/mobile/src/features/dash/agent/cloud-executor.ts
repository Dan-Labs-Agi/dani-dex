import { parseAction, summaryOf } from "./action-parser";
import { HISTORY_STEPS, SYSTEM_PROMPT, userPrompt } from "./cloud-prompt";
import type { Prediction } from "./orchestrator";

/** An OpenAI-compatible server the owner chose. There is no default: nothing is assumed. */
export interface CloudBrain {
  baseUrl: string;
  model: string;
  apiKey: string;
}

const MAX_TOKENS = 400;
const MAX_SCREEN_CHARS = 6000;
const REQUEST_TIMEOUT_MS = 90_000;

export function requestBody(model: string, task: string, history: readonly string[], screen: string): string {
  const user = [
    userPrompt(task, history.slice(-HISTORY_STEPS)),
    "Screen (accessibility tree, text only; no screenshot is available to you):",
    screen.slice(0, MAX_SCREEN_CHARS).trim() || "(the screen could not be read)",
    "Reply with exactly one <summary>…</summary> and one <tool_call>{json}</tool_call>. No other text.",
  ].join("\n\n");
  return JSON.stringify({
    model: model || "auto",
    max_tokens: MAX_TOKENS,
    temperature: 0,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: user },
    ],
  });
}

/** Sends the screen as text. A malformed action throws, which the loop already handles. */
export async function predict(
  brain: CloudBrain,
  task: string,
  history: readonly string[],
  screen: string,
  send: typeof fetch = fetch,
): Promise<Prediction> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await send(`${brain.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(brain.apiKey ? { authorization: `Bearer ${brain.apiKey}` } : {}),
      },
      body: requestBody(brain.model, task, history, screen),
      signal: abort.signal,
    });
    if (!response.ok) throw Error(`The server answered HTTP ${response.status}`);
    const reply = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    const content = reply.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw Error("The server returned no content");
    return { action: parseAction(content), summary: summaryOf(content) };
  } finally {
    clearTimeout(timer);
  }
}
