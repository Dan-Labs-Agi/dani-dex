// Hosted free chat for the phone app when the computer is off. Signed-in users only.
// Free open models served by Dan Lab's own endpoint: no Dan Lab model is involved,
// and no upstream vendor or model name ever leaves this worker.

const GATEWAY = "https://api.kilo.ai/api/gateway/chat/completions";
/**
 * The two models a client can pin. `id` is ours and is all a client ever sees;
 * the app already shows these two names. `upstream` stays inside this file: it
 * appears in no response, header, error or log line, so a client cannot tell
 * which vendor answered. `attemptMs` is per model because the deeper one takes
 * its time: measured 34s against 3s for the fast one.
 */
const MODELS = [
  { id: "dani-free", upstream: "nvidia/nemotron-3-ultra-550b-a55b:free", attemptMs: 90_000 },
  { id: "dani-free-fast", upstream: "nvidia/nemotron-3.5-lightning:free", attemptMs: 25_000 },
] as const;
type ModelId = (typeof MODELS)[number]["id"];
const MAX_MESSAGES = 24;
const MAX_CHARS = 12_000;

type Turn = { role: "user" | "assistant"; content: string };

function isChatBody(value: unknown): value is { messages: unknown[]; model?: unknown } {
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

/** The model a request asked for, or null when it left the choice to us. */
function pinnedModel(body: unknown): ModelId | "invalid" | null {
  if (!isChatBody(body) || body.model === undefined || body.model === null) return null;
  const found = MODELS.find((model) => model.id === body.model);
  return found ? found.id : "invalid";
}

/** The models to try, in order: only the pinned one, or both when unpinned. */
function modelOrder(pinned: ModelId | null): readonly (typeof MODELS)[number][] {
  if (pinned) return MODELS.filter((model) => model.id === pinned);
  return MODELS;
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
  const pinned = pinnedModel(body);
  if (pinned === "invalid") {
    return apiError(400, "invalid_model", `Pick a model: ${MODELS.map((model) => model.id).join(" or ")}.`);
  }
  for (const model of modelOrder(pinned)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), model.attemptMs);
    try {
      const response = await fetch(GATEWAY, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: model.upstream,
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
      // Our own identifier only: the client is never told which vendor answered.
      if (text) return json({ text, model: model.id });
    } catch {
      // Try the next free model.
    } finally {
      clearTimeout(timer);
    }
  }
  return apiError(503, "free_chat_busy", "Free chat is busy right now. Try again in a minute.");
}
