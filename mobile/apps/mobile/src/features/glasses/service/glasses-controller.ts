import { BackendTools, type CloudAppsResult } from "./backend-tools";
import { DAN_SERVICE, SERVICE } from "./ble";
import { BleScanner } from "./ble-scanner";
import { DEFAULT_MODEL, DEFAULT_VOICE, GlassesService, type GlassesUi } from "./glasses-service";
import type { GlassesDevice, SecretName } from "./platform";
import type { GlassesSettingsInput, GlassesState, NearbyGlasses } from "./types";

type Events = {
  onState: GlassesState;
  onLog: { line: string };
  onLevel: { level: number; micPackets: number; micLost: number; speakerDropped: number; mtu: number };
  onAskComputer: { id: string; text: string };
  onPhoneTask: { text: string };
  onStopPhoneTask: undefined;
};

const SECRETS: SecretName[] = ["apiKey", "backendToken", "openaiKey", "fishKey"];
// Android names a device by its MAC address, iOS by an identifier it makes up for this phone.
const BLUETOOTH_ADDRESS = /^(([0-9A-F]{2}:){5}[0-9A-F]{2}|[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12})$/i;

const coded = (code: string, message: string) => Object.assign(new Error(message), { code });

/**
 * What the app sees of Dani: the screen calls `attach` when it opens and `detach` when it closes,
 * and only then gets events. Secrets are saved and reported as present, never read back.
 */
export class GlassesController {
  private service: GlassesService | null = null;
  /** Asked to stay in the background. */
  private started = false;
  private attached = false;
  /** True while the screen can run a phone task that the glasses ask for. */
  private phoneTasks = false;
  private readonly scanner: BleScanner;
  private readonly listeners = new Map<keyof Events, Set<(event: never) => void>>();
  private stateNumber = 0;
  private resuming = false;

  constructor(
    private readonly device: GlassesDevice,
    readonly isSupported: () => boolean,
  ) {
    this.scanner = new BleScanner(() => device.ble());
  }

  addListener<Name extends keyof Events>(
    name: Name,
    listener: Events[Name] extends undefined ? () => void : (event: Events[Name]) => void,
  ): { remove(): void } {
    const set = this.listeners.get(name) ?? new Set();
    this.listeners.set(name, set);
    set.add(listener as (event: never) => void);
    return { remove: () => void set.delete(listener as (event: never) => void) };
  }

  private emit<Name extends keyof Events>(name: Name, event: Events[Name]): void {
    for (const listener of this.listeners.get(name) ?? []) (listener as (event: Events[Name]) => void)(event);
  }

  private readonly ui: GlassesUi = {
    onLog: (line) => this.emit("onLog", { line }),
    onStateChanged: () => void this.sendState(),
    onLevel: (level) => {
      const link = this.service?.link;
      const connected = link?.connected === true;
      this.emit("onLevel", {
        level,
        micPackets: connected ? link.micPackets : 0,
        micLost: connected ? link.micLost : 0,
        speakerDropped: connected ? link.speakerDropped : 0,
        mtu: connected ? link.mtu : 0,
      });
    },
    onAskComputer: (id, text) => this.emit("onAskComputer", { id, text }),
    onPhoneTask: (text) => this.emit("onPhoneTask", { text }),
    onStopPhoneTask: () => this.emit("onStopPhoneTask", undefined),
  };

  private async sendState(): Promise<void> {
    // The permission check answers later; only the newest state is sent.
    const number = ++this.stateNumber;
    const state = await this.getState();
    if (number === this.stateNumber) this.emit("onState", state);
  }

  /** The running service, or a new one. */
  private ensureService(): GlassesService {
    if (!this.service) {
      const service: GlassesService = new GlassesService(
        this.device,
        () => {
          this.started = false;
          this.release(service);
        },
        this.scanner,
      );
      this.service = service;
    }
    return this.service;
  }

  /** A service that neither runs in the background nor has the screen is not needed. */
  private release(service: GlassesService): void {
    if (this.service !== service || this.started || this.attached) return;
    this.service = null;
    service.destroy();
  }

  /** The service, for a caller that only acts while the screen is bound to it. */
  private get bound(): GlassesService | null {
    return this.attached ? this.service : null;
  }

  async attach(): Promise<void> {
    if (this.attached || !this.isSupported()) return;
    this.attached = true;
    const service = this.ensureService();
    service.ui = this.ui;
    service.setPhoneTasksAvailable(this.phoneTasks);
    service.screenChanged();
    await this.sendState();
  }

  async detach(): Promise<void> {
    const service = this.bound;
    if (!service) return;
    service.ui = null;
    // Without the screen nothing can follow a phone task.
    service.phoneTaskEnded("the glasses screen closed");
    service.setPhoneTasksAvailable(false);
    service.screenChanged();
    this.attached = false;
    this.release(service);
  }

  private settings() {
    const saved = this.device.settings.get();
    const has = (name: SecretName) => this.device.secrets.get(name).trim() !== "";
    return {
      model: saved.model || DEFAULT_MODEL,
      voice: saved.voice || DEFAULT_VOICE,
      search: saved.search,
      backendUrl: saved.backendUrl,
      hasApiKey: has("apiKey"),
      hasBackendToken: has("backendToken"),
      hasOpenAiKey: has("openaiKey"),
      hasFishKey: has("fishKey"),
    };
  }

  async getState(): Promise<GlassesState> {
    const permissionsGranted = await this.device.hasPermissions(true);
    const s = this.bound;
    return {
      ...this.settings(),
      supported: this.isSupported(),
      attached: s !== null,
      running: s?.running === true,
      glassesConnected: s?.glassesConnected === true,
      glassesName: s?.glassesName ?? "",
      liveState: s?.liveState ?? "off",
      speaking: s?.speaking === true,
      handsFree: s?.handsFree === true,
      voiceStatus: s?.voiceStatus ?? "",
      pendingTask: s?.pendingTask ?? "",
      lastEvent: s?.lastEvent ?? "",
      permissionsGranted,
      ignoringBattery: this.device.ignoringBattery(),
    };
  }

  /**
   * Lists the glasses that advertise nearby for a few seconds. It only reports what Bluetooth
   * really heard: Dani glasses (service id or Dani- name), Dan glasses (DAN- name or service id).
   * Nothing is made up. Needs the Nearby devices permission.
   */
  async scanNearby(seconds: number): Promise<NearbyGlasses[]> {
    const duration = Math.min(20, Math.max(3, Math.trunc(seconds)));
    if (!(await this.device.hasPermissions(false))) {
      throw coded("E_PERMISSION", "Nearby devices permission is missing");
    }
    const state = await this.adapterState();
    if (state === "Unsupported") throw coded("E_NO_BLUETOOTH", "This phone has no Bluetooth");
    if (state !== "PoweredOn") throw coded("E_BLUETOOTH_OFF", "Bluetooth is off");
    const found = new Map<string, NearbyGlasses>();
    return new Promise((resolve, reject) => {
      const stop = this.scanner.start({
        services: null,
        found: (device) => {
          const name = device.localName ?? "";
          const uuids = device.serviceUUIDs?.map((uuid) => uuid.toLowerCase()) ?? [];
          const upper = name.toUpperCase();
          const kind =
            uuids.includes(SERVICE) || upper.startsWith("DANI-")
              ? "dani"
              : uuids.includes(DAN_SERVICE) || upper.startsWith("DAN-")
                ? "dan"
                : null;
          if (kind) found.set(device.id, { name, address: device.id, rssi: device.rssi ?? 0, kind });
        },
        failed: (error) => {
          clearTimeout(timer);
          reject(coded(error.errorCode === 101 ? "E_PERMISSION" : "E_BLUETOOTH_OFF", "Bluetooth scan blocked"));
        },
      });
      const timer = setTimeout(() => {
        stop();
        resolve([...found.values()]);
      }, duration * 1000);
    });
  }

  /** A library that just started does not know the adapter yet. */
  private async adapterState(): Promise<string> {
    const ble = this.device.ble();
    const state = await ble.state();
    if (state !== "Unknown") return state;
    return new Promise((resolve) => {
      const timer = setTimeout(() => done("PoweredOff"), 2_000);
      const done = (next: string) => {
        clearTimeout(timer);
        setTimeout(() => subscription.remove(), 0);
        resolve(next);
      };
      const subscription = ble.onStateChange((next) => {
        if (next !== "Unknown") done(next);
      }, true);
    });
  }

  async getLog(): Promise<string> {
    return this.bound?.logText() ?? "";
  }

  /** Starts running in the background, which finds the glasses and keeps the link. */
  async connect(address: string | null): Promise<void> {
    if (address !== null && !BLUETOOTH_ADDRESS.test(address)) throw coded("E_ADDRESS", "Not a Bluetooth address");
    const service = this.ensureService();
    this.started = true;
    try {
      await service.start(address);
    } catch (error) {
      throw coded("E_START", `Could not start the glasses link: ${error instanceof Error ? error.name : "Error"}`);
    }
  }

  /**
   * Connects again after Android killed the app while the glasses were in use. Does nothing when
   * the user disconnected them.
   */
  async resume(): Promise<void> {
    if (this.resuming || !this.isSupported() || this.service?.running) return;
    if (!this.device.settings.get().keepConnected) return;
    this.resuming = true;
    try {
      if (await this.device.hasPermissions(false)) await this.connect(null);
    } catch {
      // The system refused; the next time the app comes to the front tries again.
    } finally {
      this.resuming = false;
    }
  }

  async disconnect(): Promise<void> {
    this.ensureService().stopEverything();
  }

  async startLive(): Promise<void> {
    this.bound?.startLive(true);
  }
  async stopLive(): Promise<void> {
    this.bound?.endTalk();
  }
  async setHandsFree(enabled: boolean): Promise<void> {
    this.bound?.setHandsFree(enabled);
  }
  async setPhoneTasksAvailable(available: boolean): Promise<void> {
    this.phoneTasks = available;
    this.bound?.setPhoneTasksAvailable(available);
  }
  async approveTask(): Promise<void> {
    this.bound?.approveTask();
  }
  async declineTask(): Promise<void> {
    this.bound?.declineTask();
  }
  async phoneTaskStarted(): Promise<void> {
    this.bound?.phoneTaskStarted();
  }
  async phoneTaskStep(app: string | null): Promise<void> {
    this.bound?.phoneTaskStep(app);
  }
  async phoneTaskEnded(reason: string | null): Promise<void> {
    this.bound?.phoneTaskEnded(reason);
  }
  async phoneTaskCancelled(): Promise<void> {
    this.bound?.phoneTaskCancelled();
  }
  async ping(): Promise<void> {
    this.bound?.link.command("ping");
  }
  async answerAsk(id: string, text: string): Promise<void> {
    this.bound?.completeAsk(id, text);
  }

  async saveSettings(next: GlassesSettingsInput): Promise<void> {
    for (const name of SECRETS) {
      const value = next[name];
      if (value != null) this.device.secrets.set(name, value.trim());
    }
    this.device.settings.set({
      model: next.model.trim() || DEFAULT_MODEL,
      voice: next.voice.trim() || DEFAULT_VOICE,
      search: next.search,
      backendUrl: next.backendUrl.trim(),
    });
    if (next.apiKey != null || next.openaiKey != null || next.fishKey != null) this.service?.credentialsChanged();
    await this.sendState();
  }

  private cloud(): BackendTools {
    return new BackendTools({
      fetch: this.device.fetch,
      config: () => ({
        url: this.device.settings.get().backendUrl,
        token: this.device.secrets.get("backendToken"),
      }),
      timeZone: () => this.device.timeZone(),
      log: () => {},
      openUrl: () => {},
    });
  }

  /** The apps of the DAN cloud and whether each is connected. */
  refreshCloudApps(): Promise<CloudAppsResult> {
    return this.cloud().cloudApps();
  }

  /** Opens the sign-in page of a cloud app in the browser. Returns an error text, or an empty string. */
  async connectCloudApp(toolkit: string): Promise<string> {
    const result = await this.cloud().connectUrl(toolkit);
    if (result.url?.startsWith("https://")) {
      await this.device.openUrl(result.url);
      return "";
    }
    return result.error?.trim() || "The cloud did not return a sign-in link.";
  }

  /** Opens Android's list of apps that battery optimization leaves alone. */
  openBatterySettings(): Promise<void> {
    return this.device.openBatterySettings();
  }

  async beep(): Promise<void> {
    this.bound?.link.command("tone");
  }
  async stopSound(): Promise<void> {
    this.bound?.link.stop();
  }
  async setVolume(percent: number): Promise<void> {
    this.bound?.link.command(`volume ${Math.min(100, Math.max(0, Math.trunc(percent)))}`);
  }

  /** Speaks text on the glasses with the phone's voice. Returns false while the voice is not ready. */
  async speak(text: string): Promise<boolean> {
    return this.bound?.speakOnGlasses(text) ?? false;
  }
}
