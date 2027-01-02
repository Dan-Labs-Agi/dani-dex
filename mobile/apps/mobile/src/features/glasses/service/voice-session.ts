/** What one conversation with a cloud voice reports. */
export interface VoiceListener {
  onLiveReady(): void;
  onLiveAudio(pcm24k: Int16Array): void;
  onLiveInterrupted(): void;
  onLiveTurnComplete(userText: string, replyText: string): void;
  onLiveClosed(reason: string): void;
  onLiveNotice(text: string): void;
  /** The provider heard the wearer talk. */
  onLiveSpeech(active: boolean): void;
  /** A tool is running, so the silence that follows is not the end of the conversation. */
  onLiveTool(active: boolean): void;
  /** The voice proposes a phone task for the user to review. */
  onLiveTask(text: string): void;
}

export interface VoiceSession {
  /** The sample rate of the microphone audio that `append` takes. */
  readonly inputRate: number;
  readonly ready: boolean;
  start(): void;
  stop(): void;
  /** 20 ms of PCM16LE at `inputRate`. */
  append(pcm: Uint8Array): void;
  /** The wearer cut the reply off. */
  interrupt(): void;
  /** How much reply audio still waits to be heard, in ms. */
  backlog(ms: number): void;
}

/** The part of the WebSocket API that the voices use. */
export interface VoiceSocket {
  binaryType: string;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type OpenSocket = (url: string, headers?: Record<string, string>) => VoiceSocket;

/** A tool's answer, as the JSON that goes back to the model. */
export type ToolResult = Record<string, unknown>;
export type ToolArgs = Record<string, unknown>;

export interface FunctionDeclaration {
  name: string;
  description: string;
  parameters?: {
    type: "OBJECT";
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
  };
}
