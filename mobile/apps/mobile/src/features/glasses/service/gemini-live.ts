import { fromBase64, pcmFromBytes, toBase64, utf8Text } from "./bytes";
import type {
  FunctionDeclaration,
  OpenSocket,
  ToolArgs,
  ToolResult,
  VoiceListener,
  VoiceSession,
  VoiceSocket,
} from "./voice-session";

const URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
const CHUNK_BYTES = 1600 * 2; // send mic audio in 100 ms pieces

export interface GeminiOptions {
  apiKey: string;
  model: string;
  voice: string;
  systemPrompt: string;
  tools: FunctionDeclaration[];
  runTool: (name: string, args: ToolArgs) => Promise<ToolResult>;
  /** Weather, news, anything current. */
  googleSearch: boolean;
}

interface Message {
  setupComplete?: unknown;
  serverContent?: {
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: Array<{ id?: string; name?: string; args?: ToolArgs }> };
  goAway?: { timeLeft?: unknown };
}

/**
 * Gemini Live API over a raw WebSocket (no SDK).
 * Mic audio in: 16 kHz PCM16. Reply audio out: 24 kHz PCM16.
 * Google's servers detect when you start and stop talking.
 */
export class GeminiLive implements VoiceSession {
  readonly inputRate = 16_000;
  ready = false;
  private closed = false;
  private socket: VoiceSocket | null = null;
  private readonly chunk = new Uint8Array(CHUNK_BYTES);
  private length = 0;
  private userText = "";
  private replyText = "";
  private tools: Promise<void> = Promise.resolve();

  constructor(
    private readonly options: GeminiOptions,
    private readonly listener: VoiceListener,
    private readonly openSocket: OpenSocket,
  ) {}

  start(): void {
    // The key goes only to Google, in the request URL as their docs require.
    const socket = this.openSocket(`${URL}?key=${this.options.apiKey}`);
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      if (this.closed) return socket.close(1000);
      socket.send(JSON.stringify(this.setupMessage()));
    };
    socket.onmessage = ({ data }) => {
      if (this.closed) return;
      this.handle(typeof data === "string" ? data : utf8Text(new Uint8Array(data as ArrayBuffer)));
    };
    socket.onclose = ({ code, reason }) => this.finish(reason ? `${reason} (code ${code})` : `closed (code ${code})`);
    socket.onerror = ({ message }) => this.finish(message || "Connection failed");
  }

  /** Gemini cannot cancel a reply on request: the service drops the rest of it. */
  interrupt(): void {}

  backlog(): void {}

  stop(): void {
    if (this.closed) return;
    this.socket?.close(1000, "user stopped");
    this.finish("stopped");
  }

  private finish(reason: string): void {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    this.listener.onLiveClosed(reason);
  }

  private send(message: object): void {
    if (this.closed) return;
    try {
      this.socket?.send(JSON.stringify(message));
    } catch {
      // The socket is closing; its close event reports why.
    }
  }

  private setupMessage(): object {
    const { model, voice, systemPrompt, tools, googleSearch } = this.options;
    const toolList: object[] = [];
    if (tools.length > 0) toolList.push({ functionDeclarations: tools });
    if (googleSearch) toolList.push({ googleSearch: {} });
    return {
      setup: {
        model: model.startsWith("models/") ? model : `models/${model}`,
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
        systemInstruction: { parts: [{ text: systemPrompt }] },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        ...(toolList.length > 0 ? { tools: toolList } : {}),
      },
    };
  }

  /** Glasses mic audio (16 kHz), any chunk size. Sent in 100 ms pieces once the session is ready. */
  append(pcm: Uint8Array): void {
    if (!this.ready) return;
    let i = 0;
    while (i < pcm.length) {
      const n = Math.min(pcm.length - i, CHUNK_BYTES - this.length);
      this.chunk.set(pcm.subarray(i, i + n), this.length);
      this.length += n;
      i += n;
      if (this.length === CHUNK_BYTES) {
        this.send({ realtimeInput: { audio: { data: toBase64(this.chunk), mimeType: "audio/pcm;rate=16000" } } });
        this.length = 0;
      }
    }
  }

  private handle(text: string): void {
    let message: Message;
    try {
      message = JSON.parse(text) as Message;
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;
    if ("setupComplete" in message) {
      this.ready = true;
      this.listener.onLiveReady();
    }
    const content = message.serverContent;
    if (content) {
      if (content.inputTranscription?.text?.trim()) this.listener.onLiveSpeech(true);
      const parts = content.modelTurn?.parts;
      if (parts) {
        this.listener.onLiveSpeech(false);
        for (const part of parts) {
          const data = part?.inlineData?.data;
          if (data) this.listener.onLiveAudio(pcmFromBytes(fromBase64(data)));
        }
      }
      this.userText += content.inputTranscription?.text ?? "";
      this.replyText += content.outputTranscription?.text ?? "";
      if (content.interrupted) this.listener.onLiveInterrupted();
      if (content.turnComplete) {
        this.listener.onLiveSpeech(false);
        this.listener.onLiveTurnComplete(this.userText.trim(), this.replyText.trim());
        this.userText = "";
        this.replyText = "";
      }
    }
    // Gemini asks the app to run a function (Gmail, Calendar...): run it, send the result back.
    for (const call of message.toolCall?.functionCalls ?? []) {
      const id = call.id ?? "";
      const name = call.name ?? "";
      this.listener.onLiveNotice(`Dani is using: ${name}`);
      this.listener.onLiveTool(true);
      // One tool at a time, in the order the model asked.
      this.tools = this.tools.then(async () => {
        const response = await this.options
          .runTool(name, call.args ?? {})
          .catch((): ToolResult => ({ error: "tools unavailable" }));
        this.send({ toolResponse: { functionResponses: [{ id, name, response }] } });
        this.listener.onLiveTool(false);
      });
    }
    if (message.goAway) {
      this.listener.onLiveNotice(`Google will end this session soon (${String(message.goAway.timeLeft)} left)`);
    }
  }
}
