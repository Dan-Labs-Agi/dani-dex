import { isFields, textOf } from "./action-parser";
import { instructions, type LiveCall, outcome, type Shown, tools } from "./gemini-protocol";

/**
 * OpenRouter's realtime messages: the OpenAI Realtime schema plus its video frame extension. Of the
 * models it serves this way, only Gemini Live takes screen frames and calls functions.
 */
export const OPENROUTER_MODEL = "google/gemini-live-1";
export const OPENROUTER_RATE = 24_000;
export const OPENROUTER_URL = `wss://openrouter.ai/api/alpha/realtime?model=${encodeURIComponent(OPENROUTER_MODEL)}`;

export type RouterEvent =
  | { type: "audio"; data: string }
  | ({ type: "call" } & LiveCall)
  | { type: "interrupted" }
  | { type: "problem"; code: string }
  | { type: "other" };

/** Must be the first message: anything sent earlier locks in the defaults. */
export function configure(control: boolean, voiceOnlyInstructions: string, extra = "", voice = true): string {
  const format = { type: "audio/pcm", rate: OPENROUTER_RATE };
  return JSON.stringify({
    type: "session.update",
    session: {
      type: "realtime",
      instructions: control ? instructions(voice) + extra : voiceOnlyInstructions,
      output_modalities: ["audio"],
      audio: {
        input: { format, turn_detection: { type: "server_vad" } },
        output: { format },
      },
      ...(control ? { tools: tools(voice), tool_choice: "auto" } : {}),
    },
  });
}

export const RESPOND = JSON.stringify({ type: "response.create" });

export const audioInput = (data: string) => JSON.stringify({ type: "input_audio_buffer.append", audio: data });

export const videoInput = (jpegBase64: string) =>
  JSON.stringify({ type: "input_video_buffer.append", video: jpegBase64 });

const item = (body: object) => JSON.stringify({ type: "conversation.item.create", item: body });

/** Carries the screen too: video frames alone aren't always seen before the next action. */
export const userMessage = (text: string | null, jpegBase64: string | null) =>
  item({
    type: "message",
    role: "user",
    content: [
      ...(jpegBase64 ? [{ type: "input_image", image_url: `data:image/jpeg;base64,${jpegBase64}` }] : []),
      ...(text === null ? [] : [{ type: "input_text", text }]),
    ],
  });

/** Gemini continues by itself after a result, so no response.create follows. */
export const callResult = (call: LiveCall, problem: string | null, screen: Shown = {}) =>
  item({ type: "function_call_output", call_id: call.id, output: JSON.stringify(outcome(problem, screen)) });

/** Server text can echo the request, so only a bare identifier is ever kept. */
export const identifier = (value: string) => (/^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : null);

/** Throws for anything that isn't an event. */
export function parseRouterEvent(message: string): RouterEvent {
  const body: unknown = JSON.parse(message);
  if (!isFields(body) || typeof body.type !== "string") throw new Error("Not an event");
  switch (body.type) {
    case "response.output_audio.delta": {
      const data = textOf(body, "delta");
      return /^[A-Za-z0-9+/]*={0,2}$/.test(data) ? { type: "audio", data } : { type: "problem", code: "invalid_audio" };
    }
    case "response.function_call_arguments.done": {
      const raw = textOf(body, "arguments");
      const args: unknown = JSON.parse(raw.trim() ? raw : "{}");
      const id = textOf(body, "call_id");
      const name = textOf(body, "name");
      if (!id || !name || !isFields(args)) throw new Error("Invalid call");
      return { type: "call", id, name, args };
    }
    case "input_audio_buffer.speech_started":
      return { type: "interrupted" };
    case "error": {
      const error = isFields(body.error) ? body.error : {};
      return { type: "problem", code: identifier(textOf(error, "code")) ?? "unknown" };
    }
    default:
      return { type: "other" };
  }
}

export type RouterFailure = "key" | "credit" | "model" | "limit" | "busy" | "timeLimit" | "failed";

/** React Native puts a refused handshake's status in the socket's error message. */
export function handshakeFailure(message: string): RouterFailure {
  const status = /\b(401|402|403|429|503)\b/.exec(message)?.[1];
  if (status === "401") return "key";
  if (status === "402") return "credit";
  if (status === "403") return "model";
  if (status === "429") return "limit";
  if (status === "503") return "busy";
  return "failed";
}

/** Null means the session ended as it should. */
export function closeFailure(code: number, reason: string): RouterFailure | null {
  if (reason === "idle_timeout" || reason === "max_session_duration") return "timeLimit";
  if (reason === "budget_exhausted") return "credit";
  return code === 1000 ? null : "failed";
}
