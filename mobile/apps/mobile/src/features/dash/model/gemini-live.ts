import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";

/** Gemini Live Interactions over WebRTC, ported from the Dash Android app. */
const API = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MODEL = "gemini-live-1";
const HANDSHAKE_MS = 15_000;

export const GEMINI_CHANNEL = "events";
export const GEMINI_GOODBYE = JSON.stringify({ event_type: "interaction.complete" });

export type DashFailure =
  | "key"
  | "credit"
  | "limit"
  | "model"
  | "busy"
  | "timeLimit"
  | "microphone"
  | "denied"
  | "sharing"
  | "failed";

export class DashError extends Error {
  constructor(readonly failure: DashFailure) {
    super(failure);
  }
}

export const VOICE_ONLY_INSTRUCTIONS =
  "You are Dash, a voice assistant on the owner's phone. You can't see the screen or control the phone. " +
  "Speak briefly.";

export function geminiSession() {
  return {
    model: MODEL,
    store: false,
    system_instruction: VOICE_ONLY_INSTRUCTIONS,
    generation_config: {
      thinking_level: "low",
      speech_config: [{ voice: "Fola", language: "en-US" }],
    },
  };
}

export function geminiFailure(status: number, body: string): DashFailure {
  if (status === 401 || status === 403 || body.includes("API_KEY_INVALID")) return "key";
  if (status === 429) return "limit";
  if (status === 404) return "model";
  return "failed";
}

/** Whether a data channel message says the session is over. One message can carry a batch of events. */
export function geminiEnded(message: string): "completed" | "failed" | null {
  let body: unknown;
  try {
    body = JSON.parse(message);
  } catch {
    return "failed";
  }
  const events = Array.isArray(body)
    ? body
    : isDynamicRecord(body) && Array.isArray(body.events)
      ? body.events
      : [body];
  for (const event of events) {
    if (!isDynamicRecord(event)) continue;
    const type = event.event_type;
    const status = type === "interaction.status_update" ? event.status : null;
    if (type === "interaction.completed" || status === "completed") return "completed";
    if (type === "interaction.cancelled" || status === "failed" || status === "cancelled") return "failed";
  }
  return null;
}

async function post(url: string, key: string, body: object): Promise<Record<string, unknown>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), HANDSHAKE_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    const text = await response.text();
    if (!response.ok) throw new DashError(geminiFailure(response.status, text));
    const answer: unknown = JSON.parse(text);
    if (!isDynamicRecord(answer)) throw new DashError("failed");
    return answer;
  } finally {
    clearTimeout(timer);
  }
}

/** Trades a WebRTC offer for Gemini's answer. */
export async function connectGemini(key: string, offer: string, session: object = geminiSession()): Promise<string> {
  const { id } = await post(API, key, session);
  if (!isString(id) || !id) throw new DashError("failed");
  const { answer_sdp: answer } = await post(`${API}/${encodeURIComponent(id)}:webrtc`, key, { offer_sdp: offer });
  if (!isString(answer) || !answer.startsWith("v=0")) throw new DashError("failed");
  return answer;
}
