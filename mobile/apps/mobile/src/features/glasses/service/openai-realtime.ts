import { REALTIME_MODEL, REALTIME_RATE, type RealtimeListener, RealtimeSession } from "./realtime-session";
import type { OpenSocket, VoiceListener, VoiceSession, VoiceSocket } from "./voice-session";

const CONNECT_TIMEOUT_MS = 8_000;

/** What the handshake error of the socket says about the HTTP status. */
function handshakeMessage(error: string): string {
  const status = Number(/\b([45]\d\d)\b/.exec(error)?.[1]);
  if (status === 400 || status === 401) return "OpenAI rejected the API key. Check it in the glasses settings.";
  if (status === 403 || status === 404) return "Check your OpenAI project's voice (Realtime) access.";
  if (status === 429) return "OpenAI API limit reached. Check API billing and limits.";
  return "Couldn't reach OpenAI voice. Check your connection and try again.";
}

/** The OpenAI Realtime socket. The protocol is in `RealtimeSession`. */
export class OpenAiRealtime implements VoiceSession, RealtimeListener {
  readonly inputRate = REALTIME_RATE;
  private readonly protocol: RealtimeSession;
  private socket: VoiceSocket | null = null;
  private closed = false;
  private queuedMs = 0;
  private timeout: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly apiKey: string,
    private readonly listener: VoiceListener,
    phoneTasks: boolean,
    private readonly openSocket: OpenSocket,
    now: () => number,
  ) {
    this.protocol = new RealtimeSession(this, (message) => this.send(message), now, phoneTasks);
  }

  get ready(): boolean {
    return !this.closed && this.protocol.ready;
  }

  start(): void {
    // The key goes only to OpenAI.
    const socket = this.openSocket(`wss://api.openai.com/v1/realtime?model=${REALTIME_MODEL}`, {
      Authorization: `Bearer ${this.apiKey}`,
    });
    this.socket = socket;
    this.timeout = setTimeout(() => this.finish(handshakeMessage("")), CONNECT_TIMEOUT_MS);
    socket.onopen = () => {
      this.clearTimeout();
      if (this.closed) socket.close(1000);
    };
    socket.onmessage = ({ data }) => {
      if (this.closed) return;
      if (typeof data !== "string") return;
      if (data.length > 300_000) return this.finish("OpenAI voice message too large.");
      this.protocol.receive(data);
    };
    socket.onclose = () => this.finish("Voice session ended.");
    socket.onerror = ({ message }) => this.finish(handshakeMessage(message ?? ""));
  }

  private clearTimeout(): void {
    if (this.timeout !== null) clearTimeout(this.timeout);
    this.timeout = null;
  }

  private send(message: string): void {
    if (this.closed) return;
    try {
      this.socket?.send(message);
    } catch {
      this.finish("Voice connection closed.");
    }
  }

  private finish(reason: string): void {
    if (this.closed) return;
    this.release();
    this.listener.onLiveClosed(reason);
  }

  private release(): void {
    this.closed = true;
    this.clearTimeout();
    this.socket?.close(1000);
    this.socket = null;
  }

  stop(): void {
    if (!this.closed) this.release();
  }

  append(pcm: Uint8Array): void {
    if (this.ready) this.protocol.append(pcm);
  }

  interrupt(): void {
    if (!this.closed) this.protocol.interrupt();
  }

  backlog(ms: number): void {
    this.queuedMs = ms;
    this.protocol.backlog(ms);
  }

  onReady(): void {
    this.listener.onLiveReady();
  }
  onSpeech(active: boolean): void {
    this.listener.onLiveSpeech(active);
  }
  onPlayback(samples: Int16Array): number {
    this.listener.onLiveAudio(samples);
    return this.queuedMs;
  }
  onInterrupt(): void {
    this.listener.onLiveInterrupted();
  }
  onTask(text: string): void {
    this.listener.onLiveTask(text);
  }
  onVoiceError(message: string): void {
    this.finish(message);
  }
}
