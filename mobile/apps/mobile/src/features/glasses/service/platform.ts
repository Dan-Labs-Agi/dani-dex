/**
 * Everything the glasses logic needs from the phone. `model/glasses-device.ts` provides it on
 * Android, `model/glasses-device-ios.ts` on iOS, and tests provide fakes.
 */
import type { AlertStore } from "./alerts";
import type { BleApi } from "./ble";
import type { WakeDecoder } from "./hey-dani";
import type { Fetch } from "./http";
import type { Note } from "./local-tools";
import type { OpenSocket } from "./voice-session";

export type SecretName = "apiKey" | "backendToken" | "openaiKey" | "fishKey";

export interface StoredSettings {
  /** Empty means the default. */
  model: string;
  voice: string;
  search: boolean;
  backendUrl: string;
  /** The user wants Dani to stay connected, also after Android killed the app. */
  keepConnected: boolean;
  /** The remembered glasses, or empty. */
  address: string;
}

/** What the "Dani is running" notice shows. */
export interface RunningNotice {
  title: string;
  text: string;
  /** A conversation is on, so the notice offers to end it. */
  endVoice: boolean;
}

export interface GlassesDevice {
  /** Monotonic milliseconds. */
  now(): number;
  /** Epoch milliseconds. */
  wallClock(): number;
  timeZone(): string;
  uuid(): string;

  ble(): BleApi;
  /** Lines about the phone (Bluetooth, permissions, network) for the log. */
  health(): Promise<string[]>;
  /** The Bluetooth permissions, and the microphone when `microphone` is set. */
  hasPermissions(microphone: boolean): Promise<boolean>;
  ignoringBattery(): boolean;
  openBatterySettings(): Promise<void>;

  settings: {
    get(): StoredSettings;
    set(patch: Partial<StoredSettings>): void;
  };
  secrets: {
    /** Empty when none is saved. */
    get(name: SecretName): string;
    /** Empty clears it. */
    set(name: SecretName, value: string): void;
  };
  notes: { read(): Note[]; write(notes: Note[]): void };
  alerts: AlertStore & {
    /** Puts the saved alerts back on the system's alarm clock and fires the overdue ones. */
    rearm(): void;
    onFire(listener: (alert: { id: number; kind: string; label: string }) => void): () => void;
  };

  /** What keeps the app running with the screen off: a foreground service on Android. */
  running: {
    /** Rejects when the system refuses. */
    start(notice: RunningNotice): Promise<void>;
    update(notice: RunningNotice): void;
    stop(): void;
    acquireWakeLock(): void;
    releaseWakeLock(): void;
    /** The buttons of the notice. */
    onAction(listener: (action: "stop" | "endVoice") => void): () => void;
  };

  /** The phone's own microphone and speaker, 16 kHz mono. */
  phoneAudio: {
    /** False when the microphone is not available. */
    startMic(onPcm: (pcm: Int16Array) => void): boolean;
    stopMic(): void;
    play(pcm: Int16Array): void;
    stopSpeaker(): void;
  };

  /** The voice of the phone. */
  speech: {
    start(): void;
    ready(): boolean;
    speak(text: string, id: string): void;
    /** The speech as a WAV file, or null when it failed. */
    synthesize(text: string): Promise<Uint8Array | null>;
    shutdown(): void;
  };

  wake: WakeDecoder;
  openUrl(url: string): Promise<void>;
  /** Null where apps cannot set an alarm in the Clock app, as on iOS. */
  setAlarmClock: ((hour: number, minute: number, label: string) => Promise<void>) | null;
  fetch: Fetch;
  openSocket: OpenSocket;
}
