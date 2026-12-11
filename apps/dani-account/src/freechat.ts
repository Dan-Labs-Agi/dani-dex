import { WORKER_CHAIN_MS } from "@openbot/contracts/dani-turn-budget";

// Hosted free chat for the phone app when the computer is off. Signed-in users only.
// Uses free models only. Model names never leave the worker.

const GATEWAY = "https://api.kilo.ai/api/gateway/chat/completions";
/**
 * Two models, not four. The fast one answers in two to three seconds and the deep one is the one that needs 35,
 * and the whole chain has to finish inside the proxy's wait: four models at 25 seconds each never fit, which is
 * how a turn ended at 120 seconds with nothing to show for it. The deep model keeps the first attempt because
 * it is the better answer; the fast one takes whatever time is left.
 */
const MODELS = ["nvidia/nemotron-3-ultra-550b-a55b:free", "nvidia/nemotron-3.5-lightning:free"];
const MAX_MESSAGES = 24;
const MAX_CHARS = 12_000;

type Turn = { role: "user" | "assistant"; content: string };

function isChatBody(value: unknown): value is { messages: unknown[] } {
  return typeof value === "object" && value !== null && "messages" in value && Array.isArray(value.messages);
}

function isTurn(value: unknown): value is Turn {
  return (
    typeof value === "object" &&
    value !== null &&
    "role" in value &&
    "content" in value &&
    (value.role === "user" || value.role === "assistant") &&
    typeof value.content === "string" &&
    value.content.trim().length > 0
  );
}

function parseTurns(body: unknown): Turn[] | null {
  if (!isChatBody(body) || body.messages.length === 0 || body.messages.length > MAX_MESSAGES) return null;
  const turns: Turn[] = [];
  let chars = 0;
  for (const item of body.messages) {
    if (!isTurn(item)) return null;
    chars += item.content.length;
    turns.push({ role: item.role, content: item.content });
  }
  if (chars > MAX_CHARS || turns[turns.length - 1]?.role !== "user") return null;
  return turns;
}

function replyText(data: unknown): string | null {
  if (typeof data !== "object" || data === null || !("choices" in data) || !Array.isArray(data.choices)) return null;
  const first = data.choices[0];
  if (typeof first !== "object" || first === null || !("message" in first)) return null;
  const message = first.message;
  if (typeof message !== "object" || message === null || !("content" in message)) return null;
  return typeof message.content === "string" && message.content.trim() ? message.content.trim() : null;
}

export async function freeChat(
  req: Request,
  json: (value: unknown, status?: number) => Response,
  apiError: (status: number, code: string, message: string) => Response,
): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "invalid_body", "Send a JSON body.");
  }
  const turns = parseTurns(body);
  if (!turns) return apiError(400, "invalid_messages", "Send up to 24 short chat turns that end with a user message.");
  const deadline = Date.now() + WORKER_CHAIN_MS;
  for (const model of MODELS) {
    const remaining = deadline - Date.now();
    if (remaining < 1_000) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    try {
      const response = await fetch(GATEWAY, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          max_tokens: 1024,
          messages: [
            { role: "system", content: "You are Dani, a helpful assistant. Keep answers clear and short." },
            ...turns,
          ],
        }),
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const text = replyText(await response.json());
      if (text) return json({ text });
    } catch {
      // Try the next free model.
    } finally {
      clearTimeout(timer);
    }
  }
  return apiError(503, "free_chat_busy", "Free chat is busy right now. Try again in a minute.");
}
