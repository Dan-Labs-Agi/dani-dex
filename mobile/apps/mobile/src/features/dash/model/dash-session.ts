import { AppState, PermissionsAndroid } from "react-native";
import type { MediaStream, RTCPeerConnection } from "react-native-webrtc";
import { create } from "zustand";
import { liveVoiceWebRtc } from "@/features/voice/model/live-voice-webrtc";
import { speechNative } from "@/features/voice/model/speech-native";
import type { CloudBrain } from "../agent/cloud-executor";
import { createSession, INTERACTION_COMPLETE } from "../agent/gemini-protocol";
import type { Outcome } from "../agent/orchestrator";
import { placeholderHint } from "../agent/placeholders";
import { chatCredentials } from "../chatgpt/account";
import { createChatHost } from "../chatgpt/chat-host";
import { SignalingStatus, signalChat } from "../chatgpt/signaling";
import { runCloudTask } from "./cloud-task";
import type { DashProvider } from "./dash-key";
import { dashNative, phoneControlSupported } from "./dash-native";
import {
  connectGemini,
  DashError,
  type DashFailure,
  GEMINI_CHANNEL,
  geminiEnded,
  geminiSession,
  VOICE_ONLY_INSTRUCTIONS,
} from "./gemini-live";
import { OPENROUTER_WIRE, openRouterLink } from "./openrouter-link";
import { GEMINI_WIRE, PhoneDriver } from "./phone-driver";

export const dashSupported = liveVoiceWebRtc !== null;
/**
 * OpenRouter carries its own audio, which the native module does. ChatGPT watches the screen, so it
 * needs phone control.
 */
export const offeredProviders: readonly DashProvider[] = !dashNative
  ? ["gemini"]
  : phoneControlSupported
    ? ["gemini", "openrouter", "chatgpt"]
    : ["gemini", "openrouter"];

const GATHER_MS = 5_000;

export type DashPhase = "idle" | "connecting" | "listening";

/** One session at a time. With phone control it goes on while other apps are in front. */
export const useDashSession = create<{
  phase: DashPhase;
  failure: DashFailure | null;
  control: boolean;
  /** How the last typed task ended. */
  note: string | null;
}>(() => ({ phase: "idle", failure: null, control: false, note: null }));

/** A typed task, such as one spoken to the glasses. */
export interface DashTask {
  text: string;
  started(): void;
  acted(): void;
  /** Null means the task succeeded. */
  ended(problem: string | null): void;
}

interface Live {
  task: DashTask | null;
  /** What the task's caller is told. Undefined until the session knows. */
  problem?: string | null;
  peer: RTCPeerConnection | null;
  channel: ReturnType<RTCPeerConnection["createDataChannel"]> | null;
  microphone: MediaStream | null;
  driver: PhoneDriver | null;
  link: { close(): void } | null;
  subscriptions: Array<{ remove(): void }>;
}

let live: Live | null = null;

function gathered(peer: RTCPeerConnection): Promise<void> {
  if (peer.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, GATHER_MS);
    peer.addEventListener("icegatheringstatechange", () => {
      if (peer.iceGatheringState !== "complete") return;
      clearTimeout(timer);
      resolve();
    });
  });
}

export function stopDash(failure: DashFailure | null = null): void {
  const current = live;
  live = null;
  useDashSession.setState({ phase: "idle", failure });
  if (!current) return;
  current.task?.ended(
    current.problem !== undefined ? current.problem : failure ? "Dash couldn’t finish the task" : "Stopped",
  );
  for (const subscription of current.subscriptions) subscription.remove();
  current.driver?.close();
  current.link?.close();
  if (current.channel?.readyState === "open") current.channel.send(INTERACTION_COMPLETE);
  current.channel?.close();
  current.peer?.close();
  for (const track of current.microphone?.getTracks() ?? []) track.stop();
  current.microphone?.release();
  speechNative?.setCallAudio?.(false);
  void dashNative?.stop();
}

/** Starts the phone's side of a session: the service that keeps it going, or the background rule. */
async function startPhone(own: Live, control: boolean): Promise<void> {
  const phone = control ? dashNative : null;
  if (!phone) {
    own.subscriptions.push(
      AppState.addEventListener("change", (next) => {
        // The system permission dialog can also background the app, so a starting session stays.
        if (next === "background" && useDashSession.getState().phase === "listening") stopDash();
      }),
    );
    return;
  }
  // The app must still be in front here, or Android refuses the microphone service.
  await phone.start(own.task === null);
  if (live !== own) {
    void phone.stop();
    return;
  }
  own.subscriptions.push(phone.addListener("onEnd", () => live === own && stopDash()));
}

/** The session is up: with control, Dash goes home and starts watching the screen. */
function listening(own: Live, control: boolean): void {
  useDashSession.setState({ phase: "listening" });
  own.task?.started();
  const phone = control ? dashNative : null;
  const driver = own.driver;
  if (!phone || !driver) return;
  void phone
    .connected(own.task === null)
    .then(() => phone.execute(JSON.stringify({ type: "home" })))
    .then(() => driver.start())
    .catch(() => live === own && stopDash("failed"));
}

function createDriver(
  own: Live,
  phone: NonNullable<typeof dashNative>,
  send: (message: string) => void,
  wire = GEMINI_WIRE,
) {
  return new PhoneDriver(
    phone,
    {
      send,
      finish: (failed, problem) => {
        if (live !== own) return;
        if (!failed) own.problem = problem ?? null;
        stopDash(failed ? "failed" : null);
      },
      acted: () => own.task?.acted(),
    },
    wire,
    own.task?.text ?? null,
  );
}

const secretsHint = () => placeholderHint(dashNative?.vaultEntries() ?? []);

async function askForMicrophone(): Promise<void> {
  const ios = dashNative?.ios;
  if (ios) {
    if (!(await ios.askMicrophone())) throw new DashError("microphone");
    return;
  }
  const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  if (permission !== PermissionsAndroid.RESULTS.GRANTED) throw new DashError("microphone");
}

/** OpenRouter: a WebSocket, with the microphone and speaker run by the native module. */
async function startOpenRouter(own: Live, key: string, control: boolean): Promise<void> {
  if (own.task === null) await askForMicrophone();
  if (live !== own) return;
  await startPhone(own, control);
  if (live !== own) return;
  let send = (_message: string) => {};
  if (control && dashNative) own.driver = createDriver(own, dashNative, (message) => send(message), OPENROUTER_WIRE);
  const link = openRouterLink(key, {
    driver: own.driver,
    control,
    voice: own.task === null,
    voiceOnlyInstructions: VOICE_ONLY_INSTRUCTIONS,
    extraInstructions: control ? secretsHint() : "",
    opened: () => live === own && listening(own, control),
    ended: (failure) => live === own && stopDash(failure),
  });
  send = link.send;
  own.link = link;
}

/** ChatGPT: the screen goes out as video and the service sends its own commands. */
async function startChatGpt(own: Live): Promise<void> {
  const native = dashNative;
  if (!native) throw new DashError("failed");
  if (own.task === null) await askForMicrophone();
  if (live !== own) return;
  const host = createChatHost(
    {
      send: (message) => void native.chatSend(message),
      activate: () => {
        if (live !== own) return;
        useDashSession.setState({ phase: "listening" });
        own.task?.started();
        void native.chatActivate();
      },
      dispatch: async (method, params) => {
        const done = await native.chatDispatch(method, params);
        if (done && ["click", "drag", "type_text", "press_key"].includes(method)) own.task?.acted();
        return done;
      },
      close: (failed, denied) => {
        if (live !== own) return;
        if (!failed) own.problem = null;
        stopDash(denied ? "denied" : failed ? "failed" : null);
      },
    },
    own.task?.text ?? null,
    !native.ios,
  );
  const signaling = new AbortController();
  own.link = {
    close() {
      signaling.abort();
      host.close();
    },
  };
  // The native module makes the WebRTC offer; OpenAI's answer to it goes back down.
  const negotiate = async (offer: string) => {
    try {
      const answer = await signalChat(offer, chatCredentials, signaling.signal);
      if (live !== own) return;
      host.receive({ type: "start", value: answer.id });
      await native.chatAnswer(answer.sdp);
    } catch (error) {
      if (live === own) stopDash(error instanceof SignalingStatus && error.accessDenied ? "denied" : "failed");
    }
  };
  own.subscriptions.push(
    native.addListener("onChat", ({ type, value }) => {
      if (live !== own) return;
      if (type === "offer") return void negotiate(value ?? "");
      if (type !== "end") return host.receive({ type, value });
      stopDash(value ? "failed" : null);
    }),
    native.addListener("onEnd", () => live === own && stopDash()),
  );
  if (!(await native.chatStart(own.task === null))) throw new DashError("sharing");
  if (live !== own) return void native.stop();
  await native.execute(JSON.stringify({ type: "home" }));
}

/** Starts talking. With `control`, Dash also sees the screen and uses the phone. */
export async function startDash(
  provider: DashProvider,
  key: string,
  control: boolean,
  task: DashTask | null = null,
): Promise<void> {
  const webRtc = liveVoiceWebRtc;
  if (!webRtc || live) return void task?.ended("Dash is busy");
  const own: Live = { task, peer: null, channel: null, microphone: null, driver: null, link: null, subscriptions: [] };
  live = own;
  useDashSession.setState({ phase: "connecting", failure: null, control, note: null });
  speechNative?.stop();
  try {
    if (provider === "openrouter") return await startOpenRouter(own, key, control);
    if (provider === "chatgpt") return await startChatGpt(own);
    let microphone: MediaStream | null = null;
    if (task === null) {
      microphone = await webRtc.mediaDevices.getUserMedia({ audio: true, video: false }).catch(() => {
        throw new DashError("microphone");
      });
      if (live !== own) {
        for (const track of microphone.getTracks()) track.stop();
        microphone.release();
        return;
      }
      own.microphone = microphone;
    }
    await startPhone(own, control);
    if (live !== own) return;
    const phone = control ? dashNative : null;
    const peer = new webRtc.RTCPeerConnection();
    own.peer = peer;
    if (microphone) for (const track of microphone.getAudioTracks()) peer.addTrack(track, microphone);
    else {
      // The model still answers with audio, which a typed task keeps quiet.
      peer.addTransceiver("audio", { direction: "recvonly" });
      peer.addEventListener("track", (event) => {
        if (event.track) event.track.enabled = false;
      });
    }
    peer.addEventListener("connectionstatechange", () => {
      if (live === own && peer.connectionState === "failed") stopDash("failed");
    });
    const channel = peer.createDataChannel(GEMINI_CHANNEL);
    own.channel = channel;
    if (phone)
      own.driver = createDriver(own, phone, (message) => {
        if (live === own && channel.readyState === "open") channel.send(message);
      });
    channel.addEventListener("open", () => {
      if (live !== own) return;
      if (microphone) speechNative?.setCallAudio?.(true);
      listening(own, control);
    });
    channel.addEventListener("close", () => {
      if (live === own) stopDash("failed");
    });
    channel.addEventListener("message", (event) => {
      if (live !== own || typeof event.data !== "string") return;
      if (own.driver) return own.driver.receive(event.data);
      const ended = geminiEnded(event.data);
      if (ended) stopDash(ended === "failed" ? "failed" : null);
    });
    const offer = await peer.createOffer({});
    await peer.setLocalDescription(offer);
    await gathered(peer);
    if (live !== own) return;
    const sdp = peer.localDescription?.sdp;
    if (!sdp) throw new DashError("failed");
    const answer = await connectGemini(key, sdp, phone ? createSession(task === null, secretsHint()) : geminiSession());
    if (live !== own) return;
    await peer.setRemoteDescription({ type: "answer", sdp: answer });
  } catch (error) {
    if (live === own) stopDash(error instanceof DashError ? error.failure : "failed");
  }
}

const describeOutcome = (outcome: Outcome) =>
  outcome.kind === "done"
    ? (outcome.answer ?? "Done")
    : outcome.kind === "infeasible"
      ? "Can’t be done"
      : outcome.reason;

/** A typed task for the owner's own server. It needs Dash Controls and no microphone. */
export async function startCloudTask(brain: CloudBrain, text: string): Promise<void> {
  const phone = dashNative;
  if (!phone || live) return;
  const own: Live = {
    task: { text, started() {}, acted() {}, ended() {} },
    peer: null,
    channel: null,
    microphone: null,
    driver: null,
    link: null,
    subscriptions: [],
  };
  live = own;
  let cancelled = false;
  own.link = {
    close: () => {
      cancelled = true;
    },
  };
  useDashSession.setState({ phase: "connecting", failure: null, control: true, note: null });
  try {
    await startPhone(own, true);
    if (live !== own) return;
    useDashSession.setState({ phase: "listening" });
    await phone.connected(false);
    await phone.execute(JSON.stringify({ type: "home" }));
    const outcome = await runCloudTask(phone, brain, text, () => cancelled);
    if (live !== own) return;
    const note = describeOutcome(outcome);
    await phone.announce(note);
    stopDash();
    useDashSession.setState({ note });
  } catch (error) {
    if (live !== own) return;
    stopDash("failed");
    useDashSession.setState({ note: error instanceof Error ? error.message : null });
  }
}
