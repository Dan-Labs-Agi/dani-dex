import { requireOptionalNativeModule } from "expo";
import { Dimensions } from "react-native";
import { isAndroid, isIOS } from "@/shared/lib/platform";
import { currentText } from "@/shared/lib/text";
import type { Element } from "../agent/elements";
import type { Place, ScreenInfo } from "../agent/screen-info";
import { type ControlState, createIosDash, type IosDash, type NativeDashIos } from "./ios-phone";

export interface PhoneScreen {
  window: number;
  field: boolean;
  elements: Element[];
  info: ScreenInfo;
}

export interface Touched {
  label: string | null;
  place: Place;
}

export interface NativePhoneState {
  /** Changes whenever another window, keyboard or field comes up; -1 while Dash may not act. */
  window: number;
  locked: boolean;
  field: boolean;
  app: string | null;
}

export interface ChatEvent {
  type: "offer" | "event" | "frame" | "interrupt" | "end";
  value: string | null;
}

/**
 * The Android calls in `modules/dash`, which decide nothing. `ios-phone.ts` makes the same calls from
 * what iOS has. A `window` names the video picture a
 * ChatGPT command answers, and the call refuses when the screen has moved on.
 */
export interface NativeDash {
  isSupported(): boolean;
  isEnabled(): boolean;
  openSettings(): void;
  takeStartRequest(): boolean;
  hasStartRequest(): boolean;
  addWidget(): boolean;
  addTile(): Promise<boolean>;
  setScreenSecure(secure: boolean): Promise<void>;

  addListener(event: "onEnd", listener: (event: { reason: string | null }) => void): { remove(): void };
  addListener(event: "onAudio", listener: (event: { data: string }) => void): { remove(): void };
  addListener(event: "onAudioFailed", listener: () => void): { remove(): void };
  addListener(event: "onChat", listener: (event: ChatEvent) => void): { remove(): void };
  /** iOS only. */
  addListener(event: "onControl", listener: (event: ControlState) => void): { remove(): void };
  /** iOS only: the app was open already when a shortcut or the widget asked for a session. */
  addListener(event: "onStartRequest", listener: () => void): { remove(): void };
  /** The microphone and speaker as 16-bit mono PCM in base64, for a model without WebRTC. */
  startAudio(rate: number): Promise<void>;
  playAudio(data: string): void;
  hushAudio(): void;
  stopAudio(): void;

  startSignIn(): Promise<void>;
  stopSignIn(): Promise<void>;
  legacyChatSession(): string | null;
  forgetLegacyChatSession(): void;
  legacyVault(): { index: string; values: Record<string, string> } | null;
  forgetLegacyVault(): void;
  /** False when the vault key needs a fresh unlock. */
  vaultUnlocked(): boolean;
  /** The value encrypted with the vault key, or null when the vault is locked. */
  vaultSeal(value: string): string | null;
  vaultFill(id: string, blob: string, apps: readonly string[]): Promise<boolean>;

  /** A typed task takes no microphone. */
  start(voice: boolean): Promise<void>;
  stop(): Promise<void>;
  connected(voice: boolean): Promise<void>;
  /** Asks to share the screen, then makes a WebRTC offer. False when the owner said no. */
  chatStart(voice: boolean): Promise<boolean>;
  chatAnswer(sdp: string): Promise<void>;
  chatSend(message: string): Promise<void>;
  chatActivate(): Promise<void>;

  generation(): number;
  screenSize(): [number, number];
  state(): Promise<NativePhoneState>;
  look(fresh: boolean): Promise<PhoneScreen>;
  touchedAt(x: number, y: number): Promise<Touched | null>;
  screenshot(): Promise<string | null>;
  ready(window: number | null): Promise<boolean>;
  gesture(method: string, params: string, window: number | null): Promise<boolean>;
  cancelGesture(id: number): Promise<void>;
  /** Types `text`, or with none presses the key named in `params`. */
  edit(params: string, text: string | null, window: number | null): Promise<boolean>;
  imeAction(): Promise<"search" | "go" | null>;
  /** With `check`, only while Dash may act on what is in front. */
  global(name: string, check: boolean, window: number | null): Promise<boolean>;
  /** False when the phone does not let Dash change it. */
  volume(up: boolean): Promise<boolean | undefined>;
  draw(params: string, window: number): Promise<boolean>;
  dismissGreeting(): Promise<void>;
  announce(text: string): Promise<boolean>;
  point(names: string[], xs: number[], ys: number[]): Promise<void>;
  press(cursor: string, index: number): Promise<boolean>;
  leaveCursors(): Promise<void>;
  apps(): Promise<Array<[string, string]>>;
  open(pkg: string): Promise<boolean>;
  confirm(message: string): Promise<boolean>;

  /** What only iOS has. */
  ios?: IosDash;
}

function iosModule(): NativeDash | null {
  const module = requireOptionalNativeModule<NativeDashIos>("DaniDexDash");
  if (!module) return null;
  return createIosDash(module, {
    screen() {
      const { width, height } = Dimensions.get("screen");
      return [Math.min(width, height), Math.max(width, height)];
    },
    words() {
      const { t } = currentText();
      return {
        allow: t("mobile.settings.dash.ask.allow"),
        deny: t("mobile.settings.dash.ask.deny"),
        session: t("mobile.settings.dash.ask.session"),
        fill: (name) => t("mobile.settings.dash.ask.fill", { name }),
      };
    },
  });
}

export const native = isAndroid ? requireOptionalNativeModule<NativeDash>("DaniDexDash") : isIOS ? iosModule() : null;
