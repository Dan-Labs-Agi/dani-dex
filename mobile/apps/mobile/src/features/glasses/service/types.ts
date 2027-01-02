export type GlassesLiveState = "off" | "connecting" | "ready";

/** What the running glasses service knows. Secrets are never in it: it only says that one is saved. */
export interface GlassesState {
  /** The phone has Android 12 or later, which the Bluetooth permissions need. */
  supported: boolean;
  /** The screen is bound to the service. */
  attached: boolean;
  /** Dani is meant to be running: connected, or looking for the glasses. */
  running: boolean;
  glassesConnected: boolean;
  /** Empty when there is no name. */
  glassesName: string;
  liveState: GlassesLiveState;
  speaking: boolean;
  permissionsGranted: boolean;
  ignoringBattery: boolean;
  model: string;
  voice: string;
  search: boolean;
  backendUrl: string;
  hasApiKey: boolean;
  hasBackendToken: boolean;
  hasOpenAiKey: boolean;
  hasFishKey: boolean;
  /** The phone listens for "Hey Dani" while the glasses are connected. */
  handsFree: boolean;
  /** What the glasses microphone is doing, or why a conversation could not start. */
  voiceStatus: string;
  /** A phone task that waits for review. Empty when there is none. */
  pendingTask: string;
  /** The last message of the glasses or their link. */
  lastEvent: string;
}

/** What the glasses link counts, sent with the microphone level. */
export interface GlassesStats {
  micPackets: number;
  micLost: number;
  speakerDropped: number;
  mtu: number;
}

/** A null or missing secret keeps the saved one. An empty secret clears it. */
export interface GlassesSettingsInput {
  apiKey?: string;
  model: string;
  voice: string;
  search: boolean;
  backendUrl: string;
  backendToken?: string;
  openaiKey?: string;
  fishKey?: string;
}

export interface CloudApps {
  /** Empty when the request worked. */
  error: string;
  apps: { toolkit: string; connected: boolean }[];
}

/** What the phone heard while scanning. Only real advertisements: nothing is listed that was not seen. */
export interface NearbyGlasses {
  name: string;
  address: string;
  rssi: number;
  /** dani: glasses on the first protocol. dan: the newer prototype, untested. */
  kind: "dani" | "dan";
}
