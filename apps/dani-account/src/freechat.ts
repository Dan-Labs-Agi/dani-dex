// Hosted free chat for the phone app when the computer is off. Signed-in users only.
// Uses free models only. Model names never leave the worker.

const GATEWAY = "https://api.kilo.ai/api/gateway/chat/completions";
const MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3.5-lightning:free",
  "openrouter/free",
];
const MAX_MESSAGES = 24;
const MAX_CHARS = 12_000;
const ATTEMPT_MS = 25_000;

type Turn = { role: "user" | "assistant"; content: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseTurns(body: unknown): Turn[] | null {
  const raw = isRecord(body) ? body.messages : undefined;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MESSAGES) return null;
  const turns: Turn[] = [];
  let chars = 0;
  for (const item of raw) {
    const role = isRecord(item) ? item.role : undefined;
    const content = isRecord(item) ? item.content : undefined;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) return null;
    chars += content.length;
    turns.push({ role, content });
  }
  if (chars > MAX_CHARS || turns[turns.length - 1]?.role !== "user") return null;
  return turns;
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
  for (const model of MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ATTEMPT_MS);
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
      const data: unknown = await response.json();
      const choices = isRecord(data) ? data.choices : undefined;
      const first: unknown = Array.isArray(choices) ? choices[0] : undefined;
      const message = isRecord(first) ? first.message : undefined;
      const text = isRecord(message) ? message.content : undefined;
      if (typeof text === "string" && text.trim()) return json({ text: text.trim() });
    } catch {
      // Try the next free model.
    } finally {
      clearTimeout(timer);
    }
  }
  return apiError(503, "free_chat_busy", "Free chat is busy right now. Try again in a minute.");
}
