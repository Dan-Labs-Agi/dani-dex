import { withButtons } from "../agent/gemini-protocol";
import {
  audioInput,
  callResult,
  closeFailure,
  configure,
  handshakeFailure,
  OPENROUTER_RATE,
  OPENROUTER_URL,
  parseRouterEvent,
  RESPOND,
  type RouterFailure,
  userMessage,
  videoInput,
} from "../agent/openrouter-protocol";
import { dashNative } from "./dash-native";
import type { PhoneDriver, Wire } from "./phone-driver";

/** About five seconds of voice. Past this the link is too slow, and old speech is no use. */
const MAX_QUEUE = 320_000;
const MAX_MESSAGE = 2_000_000;

export const OPENROUTER_WIRE: Wire = {
  picture: videoInput,
  task: (text, screen) => [userMessage(withButtons(text, screen), screen.jpegBase64 ?? null), RESPOND],
  result: (call, problem, screen) => [
    ...(screen.jpegBase64 ? [userMessage(null, screen.jpegBase64)] : []),
    callResult(call, problem, screen),
  ],
};

export interface LinkHost {
  /** Null without phone control, and then the model has no tools. */
  driver: PhoneDriver | null;
  control: boolean;
  /** Speech is the task. Otherwise the task is typed and no microphone is opened. */
  voice: boolean;
  voiceOnlyInstructions: string;
  extraInstructions: string;
  opened(): void;
  ended(failure: RouterFailure | "microphone" | null): void;
}

type HeadersSocket = new (url: string, protocols: undefined, options: { headers: Record<string, string> }) => WebSocket;

/**
 * Gemini Live through OpenRouter. Its realtime endpoint is WebSocket only, so this carries the voice
 * itself instead of using WebRTC. Returns a function that closes it.
 */
export function openRouterLink(key: string, host: LinkHost): { send(message: string): void; close(): void } {
  const native = dashNative;
  if (!native) throw new Error("No microphone for OpenRouter here");
  let closed = false;
  let opened = false;
  // React Native's WebSocket takes headers as a third argument.
  const socket = new (WebSocket as unknown as HeadersSocket)(OPENROUTER_URL, undefined, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const subscriptions = [
    native.addListener("onAudio", ({ data }) => {
      if (socket.readyState === WebSocket.OPEN && (socket.bufferedAmount ?? 0) < MAX_QUEUE)
        socket.send(audioInput(data));
    }),
    native.addListener("onAudioFailed", () => !closed && host.ended("microphone")),
  ];
  const send = (message: string) => {
    if (closed) return;
    if (socket.readyState === WebSocket.OPEN) socket.send(message);
    else host.ended("failed");
  };
  socket.onopen = () => {
    if (closed) return;
    opened = true;
    socket.send(configure(host.control, host.voiceOnlyInstructions, host.extraInstructions, host.voice));
    if (!host.voice) return host.opened();
    native.startAudio(OPENROUTER_RATE).then(
      () => !closed && host.opened(),
      () => !closed && host.ended("microphone"),
    );
  };
  socket.onerror = (event) => {
    if (!closed && !opened) host.ended(handshakeFailure((event as { message?: string }).message ?? ""));
  };
  socket.onclose = (event) => {
    if (!closed) host.ended(opened ? closeFailure(event.code ?? 0, event.reason ?? "") : "failed");
  };
  socket.onmessage = (message) => {
    if (closed || typeof message.data !== "string") return;
    if (message.data.length > MAX_MESSAGE) return host.ended("failed");
    let event: ReturnType<typeof parseRouterEvent>;
    try {
      event = parseRouterEvent(message.data);
    } catch {
      return host.ended("failed");
    }
    if (event.type === "audio") native.playAudio(event.data);
    else if (event.type === "call") host.driver?.queue(event);
    else if (event.type === "interrupted") {
      native.hushAudio();
      host.driver?.interrupt();
    }
  };
  return {
    send,
    close() {
      closed = true;
      for (const subscription of subscriptions) subscription.remove();
      native.stopAudio();
      socket.close(1000);
    },
  };
}
