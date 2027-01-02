import { AppRegistry } from "react-native";
import { type NativeDash, native } from "./native-module";
import { createPhone, type DashPhone } from "./phone";
import { fillSecret, vaultEntries } from "./vault";

export type { ChatEvent, PhoneScreen, Touched } from "./native-module";
export type { DashPhone, PhoneState } from "./phone";

type Session = Pick<
  NativeDash,
  | "isSupported"
  | "isEnabled"
  | "openSettings"
  | "takeStartRequest"
  | "hasStartRequest"
  | "addWidget"
  | "addTile"
  | "addListener"
  | "startAudio"
  | "playAudio"
  | "hushAudio"
  | "stopAudio"
  | "start"
  | "stop"
  | "connected"
  | "chatStart"
  | "chatAnswer"
  | "chatSend"
  | "chatActivate"
>;

interface DashModule extends DashPhone, Session {
  chatDispatch(method: string, params: Record<string, unknown>): Promise<boolean>;
  /** Id and label of each saved secret, never the value. */
  vaultEntries(): Array<[string, string]>;
}

function compose(module: NativeDash): DashModule {
  const { phone, dispatch } = createPhone(module, fillSecret);
  return {
    ...phone,
    chatDispatch: dispatch,
    vaultEntries: () => vaultEntries().map(({ id, label }) => [id, label]),
    isSupported: () => module.isSupported(),
    isEnabled: () => module.isEnabled(),
    openSettings: () => module.openSettings(),
    takeStartRequest: () => module.takeStartRequest(),
    hasStartRequest: () => module.hasStartRequest(),
    addWidget: () => module.addWidget(),
    addTile: () => module.addTile(),
    addListener: module.addListener.bind(module),
    startAudio: (rate) => module.startAudio(rate),
    playAudio: (data) => module.playAudio(data),
    hushAudio: () => module.hushAudio(),
    stopAudio: () => module.stopAudio(),
    start: (voice) => module.start(voice),
    stop: () => module.stop(),
    connected: (voice) => module.connected(voice),
    chatStart: (voice) => module.chatStart(voice),
    chatAnswer: (sdp) => module.chatAnswer(sdp),
    chatSend: (message) => module.chatSend(message),
    chatActivate: () => module.chatActivate(),
  };
}

export const dashNative = native ? compose(native) : null;
/** Phone control needs Android 13. */
export const phoneControlSupported = dashNative?.isSupported() === true;

// While this task runs, React Native keeps timers going behind other apps. The native side ends it.
if (dashNative) AppRegistry.registerHeadlessTask("DaniDexDash", () => () => new Promise<void>(() => undefined));
