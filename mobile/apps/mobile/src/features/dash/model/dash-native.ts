import { AppRegistry, AppState } from "react-native";
import { isAndroid } from "@/shared/lib/platform";
import { currentText } from "@/shared/lib/text";
import { type NativeDash, native } from "./native-module";
import { createPhone, type DashPhone } from "./phone";
import { fillSecret, vaultEntries } from "./vault";

export type { ControlState } from "./ios-phone";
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
  | "ios"
>;

interface DashModule extends DashPhone, Session {
  chatDispatch(method: string, params: Record<string, unknown>): Promise<boolean>;
  /** Id and label of each saved secret, never the value. */
  vaultEntries(): Array<[string, string]>;
}

/** iOS asks for Face ID only while the app is in front, so before a session and not during it. */
async function unlockVault(module: NativeDash): Promise<void> {
  if (!module.ios || AppState.currentState !== "active" || module.vaultUnlocked() || !vaultEntries().length) return;
  const { t } = currentText();
  // A no only means that saved secrets stay locked.
  await module.ios.vaultUnlock(t("mobile.settings.dash.secrets.unlock")).catch(() => false);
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
    async start(voice) {
      await unlockVault(module);
      await module.start(voice);
    },
    stop: () => module.stop(),
    connected: (voice) => module.connected(voice),
    async chatStart(voice) {
      await unlockVault(module);
      return module.chatStart(voice);
    },
    chatAnswer: (sdp) => module.chatAnswer(sdp),
    chatSend: (message) => module.chatSend(message),
    chatActivate: () => module.chatActivate(),
    ...(module.ios && { ios: module.ios }),
  };
}

export const dashNative = native ? compose(native) : null;
/** Phone control needs Android 13, or iOS 27 and a build with `PhoneControl.framework`. */
export const phoneControlSupported = dashNative?.isSupported() === true;

// While this task runs, React Native keeps timers going behind other apps. The native side ends it.
if (isAndroid && dashNative)
  AppRegistry.registerHeadlessTask("DaniDexDash", () => () => new Promise<void>(() => undefined));
