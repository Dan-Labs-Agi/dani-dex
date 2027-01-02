import { fetch } from "expo/fetch";
import { randomUUID } from "expo-crypto";
import { getCalendars } from "expo-localization";
import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import { Linking } from "react-native";
import { BleManager } from "react-native-ble-plx";
import type { Alert } from "../service/alerts";
import type { BleApi } from "../service/ble";
import { fromBase64, pcmFromBytes, pcmToBytes, toBase64 } from "../service/bytes";
import type { GlassesDevice } from "../service/platform";
import type { VoiceSocket } from "../service/voice-session";

/** The parts of the device that are the same on Android and iOS. */

let manager: BleManager | null = null;
/** Created on first use: it starts the system's Bluetooth client, and on iOS asks for permission. */
export const ble = (): BleApi => {
  manager ??= new BleManager();
  return manager as unknown as BleApi;
};

export async function networkName(): Promise<string> {
  try {
    const { type, isConnected } = await getNetworkStateAsync();
    if (!isConnected) return "none (offline)";
    if (type === NetworkStateType.WIFI) return "wifi";
    return type === NetworkStateType.CELLULAR ? "mobile data" : "other";
  } catch {
    return "unknown";
  }
}

export const common = {
  now: () => performance.now(),
  wallClock: () => Date.now(),
  timeZone: () => getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  uuid: randomUUID,
  ble,
  openUrl: async (url: string) => {
    await Linking.openURL(url);
  },
  fetch,
  openSocket: (url: string, headers?: Record<string, string>) => {
    // React Native's WebSocket takes headers as a third argument, which the DOM type lacks.
    const Socket = WebSocket as unknown as new (
      url: string,
      protocols?: string[],
      options?: { headers: Record<string, string> },
    ) => VoiceSocket;
    return headers ? new Socket(url, undefined, { headers }) : new Socket(url);
  },
};

export interface NativeAlerts {
  alertsList(): string;
  alertsAdd(kind: string, label: string, at: number): string;
  alertsRemove(ids: number[]): void;
  alertsRearm(): void;
  addListener(
    name: "onAlert",
    listener: (alert: { id: number; kind: string; label: string }) => void,
  ): { remove(): void };
}

export function alertStore(native: NativeAlerts): GlassesDevice["alerts"] {
  return {
    list: () => JSON.parse(native.alertsList()) as Alert[],
    add: (kind, label, at) => JSON.parse(native.alertsAdd(kind, label, at)) as Alert,
    remove: (ids) => native.alertsRemove(ids),
    rearm: () => native.alertsRearm(),
    onFire: (listener) => {
      const subscription = native.addListener("onAlert", listener);
      return () => subscription.remove();
    },
  };
}

export interface NativeAudio {
  startMic(): boolean;
  stopMic(): void;
  play(data: string): void;
  stopSpeaker(): void;
  addListener(name: "onMic", listener: (event: { data: string }) => void): { remove(): void };
}

export function phoneAudio(native: NativeAudio): GlassesDevice["phoneAudio"] {
  let subscription: { remove(): void } | null = null;
  const stopMic = () => {
    subscription?.remove();
    subscription = null;
    native.stopMic();
  };
  return {
    startMic: (onPcm) => {
      stopMic();
      subscription = native.addListener("onMic", ({ data }) => onPcm(pcmFromBytes(fromBase64(data))));
      return native.startMic();
    },
    stopMic,
    play: (pcm) => native.play(toBase64(pcmToBytes(pcm))),
    stopSpeaker: () => native.stopSpeaker(),
  };
}
