import { Adpcm, FRAME_BYTES, FRAME_SAMPLES, RATE } from "./audio";
import { type BleApi, type BleFailure, type BleScanned, CTRL, DAN_SERVICE, MIC, SERVICE, SPK } from "./ble";
import type { BleScanner } from "./ble-scanner";
import { fromBase64, toBase64, utf8Bytes, utf8Text } from "./bytes";
import { GlassesMic, MicWatch } from "./glasses-mic";
import { PlaybackReference } from "./playback-reference";

const IDLE_LIMIT_MS = 8_000;
const REORDER_WAIT_MS = 40;
const OPERATION_TIMEOUT_MS = 4_000;

export interface LinkListener {
  onLog(text: string): void;
  onConnection(connected: boolean, name: string | null): void;
  onEvent(text: string): void;
  onStat(level: number, bufferMs: number): void;
  /** The buffer is reused: copy what must be kept. */
  onMicAudio(pcm: Int16Array, count: number): void;
}

export interface LinkHost {
  ble: () => BleApi;
  scanner: BleScanner;
  /** Monotonic milliseconds. */
  now: () => number;
  /** The remembered address of the glasses. */
  address: () => string | null;
  saveAddress: (address: string) => void;
  /** Lines about the phone for the log, collected once. */
  health: () => Promise<string[]>;
}

function statusText(error: BleFailure | null): string {
  if (!error) return "ok"; // We closed the link ourselves.
  const status = error.androidErrorCode;
  switch (status) {
    case 0:
      return "ok";
    case 8:
      return "link lost / supervision timeout";
    case 19:
      return "glasses ended the connection";
    case 22:
      return "glasses not responding (off or out of range)";
    case 62:
      return "connection could not be established";
    case 133:
      return "Android Bluetooth error 133 (usually transient - the retry fixes it)";
    default:
      return status == null ? (error.reason ?? error.message ?? "unknown status") : `status ${status}`;
  }
}

const timed = <T>(operation: Promise<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Bluetooth operation timed out")), OPERATION_TIMEOUT_MS);
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Bluetooth LE link to the glasses. The glasses are just a mic and a speaker:
 *  - MIC  notifications: 16 kHz ADPCM audio from the glasses
 *  - SPK  writes:        16 kHz ADPCM audio to play on the glasses
 *  - CTRL text:          commands ("tone", "volume 70", "flush") and events ("button down")
 * Each audio packet: uint16 seq, int16 predictor, uint8 index, ADPCM bytes.
 */
export class GlassesLink {
  connected = false;
  mtu = 23;
  bufferMs = 0;
  /** Speaker frames that the glasses link did not accept. */
  speakerDropped = 0;
  /** These glasses cannot carry the audio, so a reconnect would fail the same way. */
  incompatible = false;

  private connecting = false;
  private device: string | null = null;
  private refreshed = false;
  /** Every connection attempt has its own number; what an older one reports is ignored. */
  private session = 0;
  private subscriptions: Array<{ remove(): void }> = [];
  private writes: Promise<unknown> = Promise.resolve();

  private readonly echo = new PlaybackReference();
  private readonly micWatch = new MicWatch();
  private readonly input: GlassesMic;
  private activityAt = 0;

  private scanStop: (() => void) | null = null;
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  private nearby = new Map<string, string>();
  private attempts = 0;
  private healthLogged = false;
  private scanRound = 0; // full filtered+unfiltered cycles this attempt
  private connectRetries = 0; // connect retries on the current target
  private directTried = false;

  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private rssiTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly host: LinkHost,
    private readonly listener: LinkListener,
  ) {
    this.input = new GlassesMic(
      (pcm, count) => this.listener.onMicAudio(this.echo.clean(pcm, count, host.now()), count),
      () => this.micWatch.frame(host.now()),
    );
  }

  get micPackets(): number {
    return this.input.packets;
  }

  get micLost(): number {
    return this.input.lost;
  }

  private log(text: string): void {
    this.listener.onLog(text);
  }

  // ---------------- connect ----------------

  /** Connects to the glasses that the user chose from the scan list, and remembers them. */
  select(address: string): void {
    this.disconnect();
    this.host.saveAddress(address);
    this.directTried = false;
    this.incompatible = false;
    this.connect();
  }

  /** True when the link is, or is being made, to another device than this one. */
  usesOtherThan(address: string): boolean {
    return this.host.address() !== address;
  }

  connect(): void {
    if (this.incompatible || this.connected || this.connecting || this.scanStop) return;
    this.attempts++;
    if (!this.healthLogged) {
      this.healthLogged = true;
      void this.host.health().then((lines) => {
        for (const line of lines) this.log(line);
      });
    }
    this.log(`Looking for the glasses... (attempt ${this.attempts})`);
    this.connectRetries = 0;
    // In a crowd a scan can miss advertisements; a saved address skips discovery
    // entirely and goes straight for the link.
    const saved = this.host.address();
    if (saved && !this.directTried) {
      this.directTried = true;
      this.log(`Trying the saved glasses address ${saved} directly - no scan needed`);
      void this.connectTo(saved);
      return;
    }
    this.scanRound = 0;
    this.startScan(true);
  }

  private async connectTo(address: string, refresh = false): Promise<void> {
    this.release();
    const session = ++this.session;
    this.device = address;
    this.connecting = true;
    if (!refresh) this.refreshed = false;
    const ble = this.host.ble();
    const stale = () => session !== this.session;
    let linked = false;
    try {
      const found = await ble.connectToDevice(address, refresh ? { refreshGatt: "OnConnected" } : {});
      if (stale()) return;
      linked = true;
      this.host.saveAddress(address); // direct link next time
      this.connectRetries = 0;
      this.subscriptions.push(ble.onDeviceDisconnected(address, (error) => this.dropped(session, error)));
      await ble.requestConnectionPriorityForDevice(address, 1).catch(() => undefined);
      // Big packets: one 20 ms audio frame each.
      const negotiated = await ble.requestMTUForDevice(address, 517).catch(() => null);
      if (stale()) return;
      if (negotiated) {
        this.mtu = negotiated.mtu;
        if (this.mtu < FRAME_BYTES + 3) {
          this.incompatible = true;
          this.log(`MTU ${this.mtu} too small for glasses audio (need ${FRAME_BYTES + 3}) - disconnecting`);
          return this.abort(session);
        }
      }
      await ble.discoverAllServicesAndCharacteristicsForDevice(address);
      const services = (await ble.servicesForDevice(address)).map((service) => service.uuid.toLowerCase());
      if (stale()) return;
      const service = [SERVICE, DAN_SERVICE].find((uuid) => services.includes(uuid));
      if (!service && !this.refreshed) {
        // Stale attribute cache (e.g. after a firmware flash): refresh once and rediscover.
        this.refreshed = true;
        this.log("Glasses service missing - refreshing the Bluetooth cache");
        this.release();
        this.session++;
        await ble.cancelDeviceConnection(address).catch(() => undefined);
        if (session + 1 !== this.session) return;
        return this.connectTo(address, true);
      }
      if (!service) {
        this.log("Glasses service missing - reconnecting");
        return this.abort(session);
      }
      const channels = (await ble.characteristicsForDevice(address, service)).map((c) => c.uuid.toLowerCase());
      if (stale()) return;
      if (![MIC, SPK, CTRL].every((uuid) => channels.includes(uuid))) {
        // Newer glasses firmware can expose the service without these characteristics.
        this.log("Glasses found, but they do not offer the expected audio channels - disconnecting");
        this.incompatible = true;
        return this.abort(session);
      }
      await this.listen(session, address, service, found.name);
    } catch (error) {
      if (stale()) return;
      if (!linked) return this.dropped(session, error as BleFailure);
      this.log(`Audio setup failed (${error instanceof Error ? error.name : "Error"}) - reconnecting`);
      this.abort(session);
    }
  }

  /** Enables the notifications, CTRL first and then MIC, per the protocol. */
  private async listen(session: number, address: string, service: string, name: string | null): Promise<void> {
    const ble = this.host.ble();
    let failed = false;
    const monitor = (characteristic: string, label: string) => {
      this.subscriptions.push(
        ble.monitorCharacteristicForDevice(address, service, characteristic, (error, update) => {
          if (session !== this.session) return;
          if (error) {
            failed = true;
            this.log(`${label} notifications: FAILED`);
            // A lost link also ends the notifications. Its own event says why, so let it come first.
            if (this.connected) setTimeout(() => this.abort(session), 200);
            return;
          }
          if (update?.value != null) this.notification(characteristic, update.value);
        }),
      );
    };
    this.characteristics = { service, address };
    // Notifications may arrive before the barrier below, so the audio state must be ready now.
    this.input.reset();
    monitor(CTRL, "CTRL");
    monitor(MIC, "MIC");
    // The library gives no answer for an enabled notification. Its operations run in order, so a
    // later read that completes means both descriptor writes are done.
    await timed(ble.readRSSIForDevice(address));
    if (session !== this.session) return;
    if (failed) {
      this.log("Audio setup failed - reconnecting");
      return this.abort(session);
    }
    this.log("CTRL notifications: on");
    this.log("MIC notifications: on");
    this.connected = true;
    this.connecting = false;
    this.attempts = 0;
    this.speakerDropped = 0;
    this.activityAt = this.host.now();
    this.watchdogTimer = setTimeout(() => this.watchdog(), 1_000);
    this.listener.onConnection(true, name);
    this.log(`Connected (packet size ${this.mtu})`);
    this.pollSignal(session);
  }

  private characteristics: { service: string; address: string } | null = null;

  /** Drops this attempt's link; `dropped` then drives the retry. */
  private abort(session: number): void {
    const address = this.device;
    if (session !== this.session || !address) return;
    void this.host
      .ble()
      .cancelDeviceConnection(address)
      .then(
        () => this.dropped(session, null),
        () => this.dropped(session, null),
      );
  }

  private dropped(session: number, error: BleFailure | null): void {
    if (session !== this.session) return;
    const address = this.device as string;
    const was = this.connected;
    this.release();
    this.session++;
    this.connected = false;
    this.connecting = false;
    this.resetAudio();
    let log: string | null = null;
    if (!this.incompatible) {
      if (was) log = `Disconnected: ${statusText(error)}`;
      else if (this.connectRetries < 3) {
        // Transient RF loss (crowd, distance) fails connects with 133/62;
        // spaced retries ride it out.
        this.connectRetries++;
        const wait = 500 * this.connectRetries;
        this.connecting = true;
        log = `Connection failed: ${statusText(error)} - retry ${this.connectRetries}/3 in ${wait} ms`;
        const attempt = this.session;
        setTimeout(() => {
          if (!this.connected && this.connecting && attempt === this.session) void this.connectTo(address);
        }, wait);
      } else {
        log = `Connection failed 3 times: ${statusText(error)}`;
        if (this.directTried) {
          this.directTried = false;
          this.scanRound = 0;
          setTimeout(() => this.rescan(), 1000);
          log += "\nDirect link to the saved address failed - scanning for the glasses instead";
        }
      }
    }
    this.listener.onConnection(false, null);
    for (const line of log?.split("\n") ?? []) this.log(line);
  }

  private release(): void {
    for (const subscription of this.subscriptions) subscription.remove();
    this.subscriptions = [];
    this.characteristics = null;
  }

  private rescan(): void {
    if (!this.connected && !this.connecting && !this.scanStop) this.startScan(true);
  }

  /**
   * Phase 1: filter on the advertised service UUID. Some firmware builds don't fit the
   * 128-bit UUID in the advertisement, so phase 2 scans unfiltered, collects everything
   * nearby, and connects to the first name starting with "Dani-".
   */
  private startScan(filtered: boolean): void {
    if (!filtered) this.nearby.clear();
    this.log(
      filtered
        ? "Scan started: filtering for the glasses' service id (15 s)"
        : "Scan started: unfiltered, listing every device nearby (10 s)",
    );
    this.scanStop = () => {};
    this.scanStop = this.host.scanner.start({
      services: filtered ? [SERVICE, DAN_SERVICE] : null,
      found: (device) => this.found(device, filtered),
      failed: (error) => this.scanFailed(error, filtered),
    });
    this.scanTimer = setTimeout(
      () => {
        if (!this.scanStop) return;
        this.stopScan();
        if (filtered) {
          this.log("Not found by service id - scanning everything nearby...");
          this.startScan(false);
          return;
        }
        const seen = [...this.nearby]
          .slice(0, 8)
          .map(([address, name]) => `${name} [${address}]`)
          .join(", ");
        this.log(`Glasses not found in scan round ${this.scanRound + 1} of 4.`);
        this.log(
          seen === ""
            ? "The phone sees NO Bluetooth devices at all - the glasses are off, out of range, or already connected to another device (laptop, another phone). Bluetooth scan itself is working."
            : `Phone sees ${this.nearby.size} device(s): ${seen}. No name starting with 'Dani' among them.`,
        );
        if (this.scanRound < 3) {
          this.scanRound++;
          this.log(`Keeping at it - round ${this.scanRound + 1} of 4 starts in 6 s`);
          setTimeout(() => this.rescan(), 6000);
        } else {
          this.log(
            "Glasses NOT FOUND after 4 rounds. Turn the glasses off and on, make sure nothing else is connected to them, then try again.",
          );
        }
      },
      filtered ? 15000 : 10000,
    );
  }

  private found(device: BleScanned, filtered: boolean): void {
    if (!this.scanStop) return;
    const name = device.name ?? device.localName;
    if (filtered) {
      this.log(`Glasses FOUND by service id: ${name ?? device.id} rssi=${device.rssi}`);
    } else {
      if (!this.nearby.has(device.id) && this.nearby.size < 30) {
        const uuids = device.serviceUUIDs?.map((uuid) => uuid.slice(0, 13)).join(", ") ?? "none";
        this.nearby.set(device.id, `${name ?? "?"} ${device.rssi}dBm`);
        this.log(`Nearby: ${name ?? "?"} ${device.id} rssi=${device.rssi} svc=${uuids}`);
      }
      if (name == null || !(name.startsWith("Dani") || name.toUpperCase().startsWith("DAN-"))) return;
      this.log(`Glasses FOUND by name: ${name} ${device.id} rssi=${device.rssi}`);
    }
    this.stopScan();
    this.log(`Connecting to ${device.id}...`);
    this.connectRetries = 0;
    void this.connectTo(device.id);
  }

  private scanFailed(error: BleFailure, filtered: boolean): void {
    this.stopScan();
    const text = `${error.reason ?? ""} ${error.message ?? ""}`;
    const code = Number(/code (\d+)/.exec(text)?.[1]);
    // The state errors of the library: powered off is 102, unauthorized 101.
    if (error.errorCode === 102) {
      this.log("Bluetooth is off");
      return;
    }
    if (error.errorCode === 101) {
      this.log("Bluetooth scan blocked - allow Bluetooth for Dani Dex in the phone's settings");
      return;
    }
    if (code === 6) {
      this.log("Scan failed: permission missing - allow 'Nearby devices'");
      return;
    }
    if (code === 2147483646 || /throttl|too frequent/i.test(text)) {
      this.log("Scan failed: Android is rate-limiting scans - waiting for the next retry");
      return;
    }
    if (filtered && (code === 8 || /unsupported/i.test(text))) {
      this.log("Scan failed: filtered scans unsupported - retrying unfiltered");
      setTimeout(() => {
        if (!this.connected && !this.connecting && !this.scanStop) this.startScan(false);
      }, 500);
      return;
    }
    this.log(`Scan failed (${error.reason ?? error.message ?? error.errorCode})`);
  }

  private stopScan(): void {
    if (this.scanTimer !== null) clearTimeout(this.scanTimer);
    this.scanTimer = null;
    const stop = this.scanStop;
    this.scanStop = null;
    stop?.();
  }

  // ---------------- while connected ----------------

  // Signal strength over time, every 10 s while connected.
  private pollSignal(session: number): void {
    const address = this.device;
    if (session !== this.session || !this.connected || !address) return;
    void this.host
      .ble()
      .readRSSIForDevice(address)
      .then(({ rssi }) => {
        if (session === this.session && rssi != null) this.log(`Glasses signal: ${rssi} dBm`);
      })
      .catch(() => undefined);
    this.rssiTimer = setTimeout(() => this.pollSignal(session), 10_000);
  }

  /** Notifications can stop while Android still reports a link: drop it, so it is made again. */
  private watchdog(): void {
    if (!this.connected) return;
    const now = this.host.now();
    const problem = this.micWatch.stalled(now)
      ? "Glasses mic stopped sending audio"
      : now - this.activityAt >= IDLE_LIMIT_MS
        ? "Glasses stopped sending notifications"
        : null;
    if (!problem) {
      this.watchdogTimer = setTimeout(() => this.watchdog(), 1_000);
      return;
    }
    this.log(`${problem} - reconnecting`);
    this.abort(this.session);
  }

  private resetAudio(): void {
    for (const timer of [this.releaseTimer, this.watchdogTimer, this.rssiTimer]) {
      if (timer !== null) clearTimeout(timer);
    }
    this.releaseTimer = this.watchdogTimer = this.rssiTimer = null;
    this.input.restart();
    this.micWatch.disable();
    this.echo.clear();
    this.bufferMs = 0;
  }

  /** Disconnects once the commands already queued have reached the glasses. */
  disconnectAfterWrites(done: () => void): void {
    const session = this.session;
    this.writes = this.writes.then(() => {
      // Deferred, so that what `done` starts does not wait inside the write queue.
      setTimeout(() => {
        if (this.session === session) this.disconnect();
        done();
      }, 0);
    });
  }

  disconnect(): void {
    this.stopScan();
    const address = this.device;
    const linked = this.connected || this.connecting;
    this.release();
    this.session++;
    this.device = null;
    this.connecting = false;
    this.connected = false;
    this.resetAudio();
    this.clearStream();
    if (address && linked) {
      void this.host
        .ble()
        .cancelDeviceConnection(address)
        .catch(() => undefined);
    }
  }

  private notification(characteristic: string, value: string): void {
    this.activityAt = this.host.now();
    let bytes: Uint8Array;
    try {
      bytes = fromBase64(value);
    } catch {
      return;
    }
    if (characteristic === MIC) {
      this.microphone(bytes);
      return;
    }
    const text = utf8Text(bytes);
    if (text.startsWith("stat ")) {
      let level = 0;
      for (const part of text.split(" ")) {
        const pair = part.split("=");
        if (pair.length !== 2) continue;
        const number = /^-?\d+$/.test(pair[1] as string) ? Number(pair[1]) : 0;
        if (pair[0] === "level") level = number;
        if (pair[0] === "buffer") this.bufferMs = number;
      }
      this.listener.onStat(level, this.bufferMs);
    } else {
      if (text === "ok flush") {
        this.echo.flushConfirmed();
        this.bufferMs = 0;
      }
      this.listener.onEvent(text);
    }
  }

  /** Reordered and lost packets are handled by `GlassesMic`. */
  private microphone(packet: Uint8Array): void {
    const { input } = this;
    const waiting = input.waiting;
    const held = input.heldSequence;
    const malformed = input.malformed;
    if (input.receive(packet) && (waiting !== input.waiting || held !== input.heldSequence)) {
      if (waiting && this.releaseTimer !== null) clearTimeout(this.releaseTimer);
      if (input.waiting) this.releaseTimer = setTimeout(() => input.releasePending(), REORDER_WAIT_MS);
    }
    if (malformed === 0 && input.malformed !== 0) this.log("Invalid glasses microphone frame");
  }

  // ---------------- public API ----------------

  command(text: string): void {
    if (text === "mic on" || text === "mic off") {
      if (this.releaseTimer !== null) clearTimeout(this.releaseTimer);
      this.input.restart();
      if (text === "mic on") this.micWatch.enable(this.host.now());
      else this.micWatch.disable();
    }
    this.writes = this.writes.then(async () => {
      const channels = this.characteristics;
      if (!channels || !this.connected) return;
      try {
        await timed(
          this.host
            .ble()
            .writeCharacteristicWithResponseForDevice(
              channels.address,
              channels.service,
              CTRL,
              toBase64(utf8Bytes(text)),
            ),
        );
        if (text === "flush") this.echo.flushSent();
      } catch {
        // A lost command: the watchdog and the duplex timeout notice a dead link.
      }
    });
  }

  // Speaker streaming: audio is queued here and a sender paces it to the
  // glasses (~0.4 s ahead of real time). Used for one-shot sounds and for AI
  // replies that arrive in bursts while they're still being generated.
  private stream = new Int16Array(RATE * 30);
  private streamLength = 0;
  private streamGeneration = 0;
  private lastQueuedAt = 0;
  private sending = false;
  private wake: (() => void) | null = null;

  /** Queue 16 kHz mono audio for the glasses' speaker. */
  streamAudio(pcm: Int16Array): void {
    if (this.streamLength + pcm.length > this.stream.length) {
      const grown = new Int16Array(Math.max(this.stream.length * 2, this.streamLength + pcm.length));
      grown.set(this.stream.subarray(0, this.streamLength));
      this.stream = grown;
    }
    this.stream.set(pcm, this.streamLength);
    this.streamLength += pcm.length;
    this.lastQueuedAt = this.host.now();
    this.wake?.();
    if (!this.sending) void this.send();
  }

  private clearStream(): void {
    this.streamLength = 0;
    this.streamGeneration++;
    this.wake?.();
  }

  /** Stop the speaker now: drop queued audio here and on the glasses. */
  stop(): void {
    this.clearStream();
    this.command("flush");
  }

  /** Audio still waiting to be sent, in ms. */
  queuedMs(): number {
    return Math.floor((this.streamLength * 1000) / RATE);
  }

  private codec = new Adpcm();
  private sequence = 0;
  private clockStart = 0;
  private sent = 0;
  private generation = -1;

  private async send(): Promise<void> {
    this.sending = true;
    const frame = new Int16Array(FRAME_SAMPLES);
    try {
      while (this.streamLength > 0) {
        // Wait for a full frame, or send the tail of a sound once it stops arriving.
        if (this.streamLength < FRAME_SAMPLES && this.host.now() - this.lastQueuedAt <= 80) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 20);
            this.wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
          this.wake = null;
          continue;
        }
        const n = Math.min(FRAME_SAMPLES, this.streamLength);
        frame.set(this.stream.subarray(0, n));
        this.stream.copyWithin(0, n, this.streamLength);
        this.streamLength -= n;
        if (this.generation !== this.streamGeneration) {
          this.generation = this.streamGeneration;
          this.clockStart = 0;
        }
        const channels = this.characteristics;
        if (!channels || !this.connected) continue;
        const now = this.host.now();
        // New burst after a pause (or after a stop): restart the pacing clock.
        if (this.clockStart === 0 || now > this.clockStart + Math.floor((this.sent * 1000) / RATE) + 300) {
          this.clockStart = now;
          this.sent = 0;
          this.codec = new Adpcm();
        }
        const { pred, index } = this.codec;
        const data = this.codec.encode(frame, 0, n);
        const packet = new Uint8Array(5 + data.length);
        packet.set([this.sequence & 0xff, (this.sequence >> 8) & 0xff, pred & 0xff, (pred >> 8) & 0xff, index]);
        packet.set(data, 5);
        try {
          await timed(
            this.host
              .ble()
              .writeCharacteristicWithoutResponseForDevice(channels.address, channels.service, SPK, toBase64(packet)),
          );
          this.echo.remember(packet, this.host.now());
        } catch {
          this.speakerDropped++;
        }
        this.sequence = (this.sequence + 1) & 0xffff;
        this.sent += n;
        const ahead = this.clockStart + Math.floor((this.sent * 1000) / RATE) - 400 - this.host.now();
        if (ahead > 0) await sleep(ahead);
      }
    } finally {
      this.sending = false;
    }
  }
}
