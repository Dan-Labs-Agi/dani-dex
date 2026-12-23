import type {
  DraftAttachment,
  DuplexChatModel,
  SpeechAudio,
  SpeechModelStatus,
  SpeechSettings,
  VoiceChatReply,
  VoiceLiveEvent,
  VoiceLiveSession,
  VoiceModelStatus,
  VoiceServerProbe,
  VoiceServerSettings,
  VoiceSettings,
  VoiceSettingsState,
  VoiceStream,
  VoiceTranscriptionResult,
} from "@dani-dex/contracts/ipc";
import {
  decodeLiveVoiceSessionResponse,
  isLiveVoiceName,
  LIVE_VOICE_CAPABILITY,
  LIVE_VOICE_ROUTES,
} from "@dani-dex/contracts/team-protocol/live-voice-v1";
import { sourceText } from "@dani-dex/i18n/source";
import type { WebContents } from "electron";
import type { AgentService } from "../../backend/agent/agent-service";
import { runCauseEffect } from "../../backend/effect-boundary";
import { liveVoiceOf } from "../live-voice-choice";
import { acceptEmpty } from "../remote-servers/remote-host-decoding";
import type { RemoteServerManager } from "../remote-servers/remote-server-manager";
import { voiceLiveEventFromWire } from "../team-api/route-live-voice";
import { GEMINI_CHAT_URL, GROQ_CHAT_URL, OPENCODE_ZEN_URL, streamChat } from "../voice/voice-chat-stream";
import type { VoiceServerService } from "../voice/voice-server-service";
import type { VoiceSpeechService } from "../voice/voice-speech-service";
import type { VoiceTranscriptionService } from "../voice/voice-transcription-service";
import { agentRequest } from "./agent-inputs";
import { eventPayloadHandler, handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import { routeToServer } from "./route-to-server";
import {
  parseSpeechApiKey,
  parseSpeechInput,
  parseSpeechSettings,
  parseVoiceApiKey,
  parseVoiceChatInput,
  parseVoiceLiveStart,
  parseVoiceLiveStop,
  parseVoiceModelRequest,
  parseVoiceRecording,
  parseVoiceServerConnection,
  parseVoiceServerSave,
  parseVoiceSettings,
  parseVoiceStream,
  parseVoiceStreamAudio,
  parseVoiceTranscription,
} from "./voice-inputs";

const VOICE_CHAT_MODEL = "mimo-v2.6-flash-free";
const VOICE_CHAT_SYSTEM = "You are Dani, a voice assistant. Answer in one or two short spoken sentences.";

const DUPLEX_CHAT_TARGETS = {
  groq: { url: GROQ_CHAT_URL, model: "llama-3.3-70b-versatile", name: "Groq" },
  gemini: { url: GEMINI_CHAT_URL, model: "gemini-3.5-flash-lite", name: "Google Gemini" },
} as const;

/** Where a full-duplex reply is generated. OpenCode free needs no key; the others use the key saved for dictation or spoken replies. */
function duplexChatTarget(
  choice: DuplexChatModel,
  keys: Record<"groq" | "gemini", string | null>,
): { url: string; key: string; model: string } {
  if (choice === "opencode") return { url: OPENCODE_ZEN_URL, key: "public", model: VOICE_CHAT_MODEL };
  const target = DUPLEX_CHAT_TARGETS[choice];
  const key = keys[choice];
  if (!key) throw new Error(sourceText("error.voice.cloud.keyRequired", { provider: target.name }));
  return { url: target.url, key, model: target.model };
}

export interface VoiceIpcDependencies {
  voice: VoiceTranscriptionService;
  speech: VoiceSpeechService;
  server: VoiceServerService;
  service: Pick<AgentService, "prepareVoiceRecording" | "startLiveVoice" | "stopLiveVoice">;
  remoteServers: Pick<RemoteServerManager, "request" | "supportsCapability" | "on">;
  forwardLiveEvent(event: VoiceLiveEvent): void;
}

const REMOTE_LIVE_START_TIMEOUT_MS = 60_000;

export function voiceIpcHandlers({
  voice,
  speech,
  server,
  service,
  remoteServers,
  forwardLiveEvent,
}: VoiceIpcDependencies): Pick<IpcGroupHandlers, "voice"> {
  const liveSessions = new WeakMap<WebContents, Set<string>>();
  const remoteSessions = new Map<string, string>();
  const stopLive = (sessionId: string): Promise<void> => {
    const serverId = remoteSessions.get(sessionId);
    if (serverId === undefined) return runCauseEffect(service.stopLiveVoice(sessionId));
    remoteSessions.delete(sessionId);
    return runCauseEffect(
      remoteServers.request(serverId, LIVE_VOICE_ROUTES.stop, acceptEmpty, {
        method: "POST",
        body: { sessionId },
      }),
    );
  };
  remoteServers.on("liveVoice", (_serverId, event) => {
    if (event.kind === "ended") remoteSessions.delete(event.sessionId);
    forwardLiveEvent(voiceLiveEventFromWire(event));
  });
  remoteServers.on("changed", (servers) => {
    const online = new Set(servers.filter((summary) => summary.state === "online").map(({ id }) => id));
    for (const [sessionId, serverId] of remoteSessions)
      if (!online.has(serverId)) {
        void stopLive(sessionId).catch(() => undefined);
        forwardLiveEvent({ type: "ended", sessionId, error: null });
      }
  });
  const stopLiveSessions = (owner: WebContents) => {
    const sessions = liveSessions.get(owner);
    if (!sessions) return;
    for (const sessionId of sessions) void stopLive(sessionId).catch(() => undefined);
    sessions.clear();
  };
  const watchLiveOwner = (owner: WebContents, sessionId: string) => {
    const sessions = liveSessions.get(owner);
    if (sessions) {
      sessions.add(sessionId);
      return;
    }
    liveSessions.set(owner, new Set([sessionId]));
    owner.once("destroyed", () => stopLiveSessions(owner));
    owner.on("render-process-gone", () => stopLiveSessions(owner));
    owner.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) stopLiveSessions(owner);
    });
  };
  return {
    voice: {
      getModelStatus: handler((): Promise<VoiceModelStatus> => runCauseEffect(voice.getModelStatus())),
      getModelStatuses: handler((): Promise<VoiceModelStatus[]> => runCauseEffect(voice.getModelStatuses())),
      prepareModel: handler(
        (): Promise<VoiceModelStatus> =>
          server.dictates()
            ? Promise.resolve({ modelId: voice.getSettings().modelId, phase: "ready", progress: 100, message: null })
            : runCauseEffect(voice.prepareModel()),
      ),
      downloadModel: payloadHandler(
        parseVoiceModelRequest,
        ({ modelId }): Promise<VoiceModelStatus> => runCauseEffect(voice.downloadModel(modelId)),
      ),
      cancelModelDownload: payloadHandler(
        parseVoiceModelRequest,
        ({ modelId }): Promise<VoiceModelStatus> => runCauseEffect(voice.cancelModelDownload(modelId)),
      ),
      removeModel: payloadHandler(
        parseVoiceModelRequest,
        ({ modelId }): Promise<VoiceModelStatus> => runCauseEffect(voice.removeModel(modelId)),
      ),
      getSettings: handler((): VoiceSettingsState => voice.getSettings()),
      setSettings: payloadHandler(
        parseVoiceSettings,
        (settings): Promise<VoiceSettings> => runCauseEffect(voice.setSettings(settings)),
      ),
      transcribe: payloadHandler(
        parseVoiceTranscription,
        ({ audio }): Promise<VoiceTranscriptionResult> =>
          runCauseEffect(
            server.dictates() ? server.transcribe(audio, voice.getSettings().language) : voice.transcribe(audio),
          ),
      ),
      setApiKey: payloadHandler(parseVoiceApiKey, async ({ provider, key }): Promise<VoiceModelStatus> => {
        const status = await runCauseEffect(voice.setApiKey(provider, key));
        if (provider !== "groq") await runCauseEffect(speech.announceStatus());
        return status;
      }),
      startStream: handler((): Promise<VoiceStream> => runCauseEffect(voice.startStream())),
      appendStream: payloadHandler(
        parseVoiceStreamAudio,
        (audio): Promise<void> => runCauseEffect(voice.appendStream(audio)),
      ),
      finishStream: payloadHandler(
        parseVoiceStream,
        (stream): Promise<VoiceTranscriptionResult> => runCauseEffect(voice.finishStream(stream)),
      ),
      cancelStream: payloadHandler(parseVoiceStream, (stream): void => voice.cancelStream(stream)),
      getSpeechSettings: handler((): SpeechSettings => speech.getSettings()),
      setSpeechSettings: payloadHandler(
        parseSpeechSettings,
        (settings): Promise<SpeechSettings> => runCauseEffect(speech.setSettings(settings)),
      ),
      getSpeechModelStatus: handler((): Promise<SpeechModelStatus> => runCauseEffect(speech.getModelStatus())),
      setSpeechApiKey: payloadHandler(parseSpeechApiKey, async ({ provider, key }): Promise<SpeechModelStatus> => {
        if (provider === "elevenlabs") {
          await runCauseEffect(voice.setApiKey("elevenlabs", key));
          return runCauseEffect(speech.announceStatus());
        }
        const status = await runCauseEffect(speech.setProviderApiKey(provider, key));
        // Cartesia, Fish Audio and Gradium share one key for dictation and spoken replies.
        if (provider === "cartesia" || provider === "fish" || provider === "gradium")
          await runCauseEffect(voice.setApiKey(provider, key));
        return status;
      }),
      downloadSpeechModel: handler((): Promise<SpeechModelStatus> => runCauseEffect(speech.downloadModel())),
      cancelSpeechModelDownload: handler(
        (): Promise<SpeechModelStatus> => runCauseEffect(speech.cancelModelDownload()),
      ),
      removeSpeechModel: handler((): Promise<SpeechModelStatus> => runCauseEffect(speech.removeModel())),
      speak: payloadHandler(
        parseSpeechInput,
        (input): Promise<SpeechAudio> =>
          runCauseEffect(server.speaks() ? server.speak(input.text) : speech.speak(input)),
      ),
      warmSpeech: handler((): Promise<void> => (server.speaks() ? Promise.resolve() : runCauseEffect(speech.warm()))),
      chatReply: payloadHandler(parseVoiceChatInput, async ({ text }): Promise<VoiceChatReply> => {
        const pieces: string[] = [];
        const target = duplexChatTarget(speech.getSettings().duplexChat, {
          groq: voice.apiKey("groq"),
          gemini: speech.apiKey("gemini"),
        });
        for await (const piece of streamChat(fetch, {
          url: target.url,
          key: target.key,
          model: target.model,
          system: VOICE_CHAT_SYSTEM,
          user: text,
          signal: AbortSignal.timeout(30_000),
        })) {
          pieces.push(piece);
        }
        return { text: pieces.join("").trim() };
      }),
      keepRecording: payloadHandler(parseVoiceRecording, async ({ audio }): Promise<DraftAttachment> => {
        const [draft] = await runCauseEffect(service.prepareVoiceRecording(audio));
        if (!draft) throw new Error(sourceText("error.voice.recordingNotKept"));
        return draft;
      }),
      getServer: handler((): VoiceServerSettings | null => server.get()),
      probeServer: payloadHandler(
        parseVoiceServerConnection,
        (connection): Promise<VoiceServerProbe> => runCauseEffect(server.probe(connection)),
      ),
      setServer: payloadHandler(
        parseVoiceServerSave,
        (save): Promise<VoiceServerSettings | null> => runCauseEffect(server.set(save.server)),
      ),
      startLive: eventPayloadHandler(
        agentRequest(parseVoiceLiveStart),
        async (event, { serverId, payload: input }): Promise<VoiceLiveSession> => {
          const settings = speech.getSettings();
          if (!settings.codexLive) throw new Error(sourceText("error.voice.live.off"));
          const codexLiveVoice = liveVoiceOf(settings);
          const session = await routeToServer(serverId, {
            local: () => runCauseEffect(service.startLiveVoice(input, codexLiveVoice)),
            remote: async (target) => {
              if (!remoteServers.supportsCapability(target, LIVE_VOICE_CAPABILITY))
                throw new Error(sourceText("error.team.liveVoiceUnsupported"));
              const started = await runCauseEffect(
                remoteServers.request(target, LIVE_VOICE_ROUTES.start, decodeLiveVoiceSessionResponse, {
                  method: "POST",
                  body: {
                    agentId: input.agentId,
                    sdp: input.sdp,
                    ...(isLiveVoiceName(codexLiveVoice) ? { voice: codexLiveVoice } : {}),
                  },
                  timeoutMs: REMOTE_LIVE_START_TIMEOUT_MS,
                }),
              );
              remoteSessions.set(started.sessionId, target);
              return started;
            },
          });
          if (event.sender.isDestroyed()) {
            await stopLive(session.sessionId);
            throw new Error(sourceText("error.voice.live.disconnected"));
          }
          watchLiveOwner(event.sender, session.sessionId);
          return session;
        },
      ),
      stopLive: eventPayloadHandler(parseVoiceLiveStop, ({ sender }, { sessionId }): Promise<void> => {
        liveSessions.get(sender)?.delete(sessionId);
        return stopLive(sessionId);
      }),
    },
  };
}
