import type { NativeModule } from "expo";
import { fromBase64 } from "../service/bytes";
import type { GlassesDevice } from "../service/platform";
import { alertStore, ble, common, networkName, phoneAudio } from "./glasses-device-common";
import { glassesStorage } from "./glasses-storage";

type Events = {
  onAlert: (event: { id: number; kind: string; label: string }) => void;
  onMic: (event: { data: string }) => void;
};

/** The Swift side, in `modules/glasses`: only what iOS offers no JavaScript way to do. */
export declare class GlassesIos extends NativeModule<Events> {
  alertsList(): string;
  alertsAdd(kind: string, label: string, at: number): string;
  alertsRemove(ids: number[]): void;
  alertsRearm(): void;
  micGranted(): boolean;
  requestMic(): Promise<boolean>;
  startMic(): boolean;
  stopMic(): void;
  play(data: string): void;
  stopSpeaker(): void;
  ttsSpeak(text: string): void;
  ttsSynthesize(text: string): Promise<string | null>;
  ttsShutdown(): void;
}

/** "Unknown" is the library before it has heard from the system, which is not a refusal. */
const bluetoothAllowed = async () => (await ble().state()) !== "Unauthorized";

export function iosGlassesDevice(native: GlassesIos): GlassesDevice {
  return {
    // No earlier iOS version saved anything.
    ...glassesStorage({ readLegacy: () => null, clearLegacy: () => {} }),
    ...common,
    health: async () => {
      const [state, network] = await Promise.all([
        ble()
          .state()
          .catch(() => "Unknown"),
        networkName(),
      ]);
      return [
        `Bluetooth: ${state === "PoweredOff" ? "OFF - turn Bluetooth on" : state === "Unauthorized" ? "not allowed" : "on"}`,
        `Phone network: ${network}`,
      ];
    },
    hasPermissions: async (microphone) => (await bluetoothAllowed()) && (!microphone || native.micGranted()),
    // iOS has no battery list to be on.
    ignoringBattery: () => true,
    openBatterySettings: async () => {},
    alerts: alertStore(native),
    // There is no service to start: the `bluetooth-central` background mode wakes the app.
    running: {
      start: async () => {},
      update: () => {},
      stop: () => {},
      acquireWakeLock: () => {},
      releaseWakeLock: () => {},
      onAction: () => () => {},
    },
    phoneAudio: phoneAudio(native),
    speech: {
      start: () => {},
      ready: () => true,
      speak: (text) => native.ttsSpeak(text),
      synthesize: async (text) => {
        const data = await native.ttsSynthesize(text);
        return data === null ? null : fromBase64(data);
      },
      shutdown: () => native.ttsShutdown(),
    },
    // "Hey Dani" needs the Vosk engine, which only the Android module carries.
    wake: {
      open: () => Promise.reject(new Error("No wake-word engine on iOS")),
      reset: async () => {},
      accept: async () => null,
      close: async () => {},
    },
    setAlarmClock: null,
  };
}

export const requestIosPermissions = async (native: GlassesIos): Promise<boolean> =>
  (await native.requestMic()) && (await bluetoothAllowed());
