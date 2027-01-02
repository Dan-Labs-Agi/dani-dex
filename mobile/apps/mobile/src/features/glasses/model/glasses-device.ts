import type { NativeModule } from "expo";
import { fetch } from "expo/fetch";
import { randomUUID } from "expo-crypto";
import { getCalendars } from "expo-localization";
import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import { AppRegistry, Linking, PermissionsAndroid } from "react-native";
import { BleManager } from "react-native-ble-plx";
import type { Alert } from "../service/alerts";
import type { BleApi } from "../service/ble";
import { fromBase64, pcmFromBytes, pcmToBytes, toBase64 } from "../service/bytes";
import type { LegacyData } from "../service/migration";
import type { GlassesDevice, RunningNotice } from "../service/platform";
import type { VoiceSocket } from "../service/voice-session";
import { glassesStorage } from "./glasses-storage";

type Events = {
  onAction: (event: { action: "stop" | "endVoice" }) => void;
  onAlert: (event: { id: number; kind: string; label: string }) => void;
  onMic: (event: { data: string }) => void;
};

/** The Kotlin side, in `modules/glasses`: only what Android offers no JavaScript way to do. */
export declare class GlassesAndroid extends NativeModule<Events> {
  startForeground(title: string, text: string, endVoice: boolean): Promise<void>;
  updateForeground(title: string, text: string, endVoice: boolean): void;
  stopForeground(): void;
  acquireWakeLock(): void;
  releaseWakeLock(): void;
  ignoringBattery(): boolean;
  alertsList(): string;
  alertsAdd(kind: string, label: string, at: number): string;
  alertsRemove(ids: number[]): void;
  alertsRearm(): void;
  startMic(): boolean;
  stopMic(): void;
  play(data: string): void;
  stopSpeaker(): void;
  ttsStart(): void;
  ttsReady(): boolean;
  ttsSpeak(text: string, id: string): void;
  ttsSynthesize(text: string): Promise<string | null>;
  ttsShutdown(): void;
  wakeOpen(grammar: string): Promise<void>;
  wakeReset(): Promise<void>;
  wakeAccept(data: string): Promise<string | null>;
  wakeClose(): Promise<void>;
  setAlarm(hour: number, minute: number, label: string): Promise<void>;
  readLegacy(): LegacyData | null;
  clearLegacy(): void;
}

const { BLUETOOTH_SCAN, BLUETOOTH_CONNECT, RECORD_AUDIO } = PermissionsAndroid.PERMISSIONS;

type Permission = Parameters<typeof PermissionsAndroid.check>[0];
const granted = (permission: Permission | undefined) =>
  permission ? PermissionsAndroid.check(permission) : Promise.resolve(false);

// While this task runs, React Native keeps timers going behind other apps. The native side starts
// and ends it with the foreground service.
export function registerGlassesTask(): void {
  AppRegistry.registerHeadlessTask("DaniDexGlasses", () => () => new Promise<void>(() => undefined));
}

export function androidGlassesDevice(native: GlassesAndroid): GlassesDevice {
  let manager: BleManager | null = null;
  // Created on first use: it starts the system's Bluetooth client.
  const ble = () => {
    manager ??= new BleManager();
    return manager as unknown as BleApi;
  };
  const alerts = () => JSON.parse(native.alertsList()) as Alert[];
  const notice = ({ title, text, endVoice }: RunningNotice) => [title, text, endVoice] as const;

  return {
    ...glassesStorage(native),
    now: () => performance.now(),
    wallClock: () => Date.now(),
    timeZone: () => getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    uuid: randomUUID,
    ble,
    health: async () => {
      const [state, scan, connect, network] = await Promise.all([
        ble()
          .state()
          .catch(() => "Unknown"),
        granted(BLUETOOTH_SCAN),
        granted(BLUETOOTH_CONNECT),
        getNetworkStateAsync().then(
          ({ type, isConnected }) => {
            if (!isConnected) return "none (offline)";
            if (type === NetworkStateType.WIFI) return "wifi";
            return type === NetworkStateType.CELLULAR ? "mobile data" : "other";
          },
          () => "unknown",
        ),
      ]);
      return [
        `Bluetooth adapter: ${state === "PoweredOff" ? "OFF - turn Bluetooth on" : "on"}`,
        `Permissions: Nearby devices (scan) ${scan ? "ok" : "MISSING"}, Bluetooth connect ${connect ? "ok" : "MISSING"}`,
        `Phone network: ${network}`,
      ];
    },
    hasPermissions: async (microphone) => {
      const needed = [BLUETOOTH_SCAN, BLUETOOTH_CONNECT, ...(microphone ? [RECORD_AUDIO] : [])];
      return (await Promise.all(needed.map(granted))).every(Boolean);
    },
    ignoringBattery: () => native.ignoringBattery(),
    openBatterySettings: () => Linking.sendIntent("android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS"),
    alerts: {
      list: alerts,
      add: (kind, label, at) => JSON.parse(native.alertsAdd(kind, label, at)) as Alert,
      remove: (ids) => native.alertsRemove(ids),
      rearm: () => native.alertsRearm(),
      onFire: (listener) => {
        const subscription = native.addListener("onAlert", listener);
        return () => subscription.remove();
      },
    },
    running: {
      start: (next) => native.startForeground(...notice(next)),
      update: (next) => native.updateForeground(...notice(next)),
      stop: () => native.stopForeground(),
      acquireWakeLock: () => native.acquireWakeLock(),
      releaseWakeLock: () => native.releaseWakeLock(),
      onAction: (listener) => {
        const subscription = native.addListener("onAction", ({ action }) => listener(action));
        return () => subscription.remove();
      },
    },
    phoneAudio: (() => {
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
    })(),
    speech: {
      start: () => native.ttsStart(),
      ready: () => native.ttsReady(),
      speak: (text, id) => native.ttsSpeak(text, id),
      synthesize: async (text) => {
        const data = await native.ttsSynthesize(text);
        return data === null ? null : fromBase64(data);
      },
      shutdown: () => native.ttsShutdown(),
    },
    wake: {
      open: (grammar) => native.wakeOpen(grammar),
      reset: () => native.wakeReset(),
      accept: (pcm) => native.wakeAccept(toBase64(pcm)),
      close: () => native.wakeClose(),
    },
    openUrl: async (url) => {
      await Linking.openURL(url);
    },
    setAlarmClock: (hour, minute, label) => native.setAlarm(hour, minute, label),
    fetch,
    openSocket: (url, headers) => {
      // React Native's WebSocket takes headers as a third argument, which the DOM type lacks.
      const Socket = WebSocket as unknown as new (
        url: string,
        protocols?: string[],
        options?: { headers: Record<string, string> },
      ) => VoiceSocket;
      return headers ? new Socket(url, undefined, { headers }) : new Socket(url);
    },
  };
}
