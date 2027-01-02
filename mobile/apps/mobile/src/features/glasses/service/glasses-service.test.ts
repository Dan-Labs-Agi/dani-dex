import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Alert } from "./alerts";
import { Adpcm, FRAME_BYTES, FRAME_SAMPLES } from "./audio";
import { type BleApi, type BleFailure, type BleScanned, CTRL, MIC, SERVICE, SPK } from "./ble";
import { fromBase64, toBase64, utf8Bytes, utf8Text } from "./bytes";
import { GlassesController } from "./glasses-controller";
import { migrate } from "./migration";
import type { GlassesDevice, RunningNotice, StoredSettings } from "./platform";
import { encodePacket, filled } from "./test-support";
import type { VoiceSocket } from "./voice-session";

const ADDRESS = "AA:BB:CC:DD:EE:FF";

/** Glasses that answer the way the firmware does. */
class Glasses implements BleApi {
  commands: string[] = [];
  speakerFrames = 0;
  linked = false;
  private sequence = 0;
  private readonly codec = new Adpcm();
  private readonly monitors = new Map<string, (error: BleFailure | null, value: { value: string } | null) => void>();
  private gone: ((error: BleFailure | null) => void) | null = null;

  state = async () => "PoweredOn";
  onStateChange = () => ({ remove() {} });
  startDeviceScan = (_: unknown, __: unknown, listener: (e: BleFailure | null, d: BleScanned | null) => void) => {
    setTimeout(() => {
      listener(null, { id: ADDRESS, name: "Dani-1", localName: "Dani-1", rssi: -40, serviceUUIDs: [SERVICE] });
    }, 100);
  };
  stopDeviceScan = () => {};
  connectToDevice = async () => {
    this.linked = true;
    return { name: "Dani-1" };
  };
  cancelDeviceConnection = async () => {
    this.linked = false;
  };
  onDeviceDisconnected = (_: string, listener: (error: BleFailure | null) => void) => {
    this.gone = listener;
    return {
      remove: () => {
        this.gone = null;
      },
    };
  };
  requestConnectionPriorityForDevice = async () => undefined;
  requestMTUForDevice = async () => ({ mtu: 247 });
  discoverAllServicesAndCharacteristicsForDevice = async () => undefined;
  servicesForDevice = async () => [{ uuid: SERVICE.toUpperCase() }];
  characteristicsForDevice = async () => [MIC, SPK, CTRL].map((uuid) => ({ uuid }));
  monitorCharacteristicForDevice = (
    _: string,
    __: string,
    characteristic: string,
    listener: (error: BleFailure | null, value: { value: string } | null) => void,
  ) => {
    this.monitors.set(characteristic, listener);
    return { remove: () => void this.monitors.delete(characteristic) };
  };
  readRSSIForDevice = async () => ({ rssi: -50 });
  writeCharacteristicWithResponseForDevice = async (_: string, __: string, ___: string, value: string) => {
    const command = utf8Text(fromBase64(value));
    this.commands.push(command);
    if (command.startsWith("gate ")) setTimeout(() => this.say(`ok gate=${command.slice(5)}`), 10);
    if (command === "flush") setTimeout(() => this.say("ok flush"), 10);
  };
  writeCharacteristicWithoutResponseForDevice = async () => {
    this.speakerFrames++;
  };

  say(text: string) {
    this.monitors.get(CTRL)?.(null, { value: toBase64(utf8Bytes(text)) });
  }
  hear(frames: number) {
    for (let i = 0; i < frames; i++) {
      const packet = new Uint8Array(FRAME_BYTES);
      encodePacket(this.codec, packet, this.sequence++, filled(FRAME_SAMPLES, 2_000));
      this.monitors.get(MIC)?.(null, { value: toBase64(packet) });
    }
  }
  drop() {
    this.linked = false;
    this.gone?.({ androidErrorCode: 8 });
  }
}

class Socket implements VoiceSocket {
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
  onerror: ((event: { message?: string }) => void) | null = null;
  sent: Array<Record<string, never>> = [];
  closed = false;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

function phone() {
  const glasses = new Glasses();
  const sockets: Socket[] = [];
  const secrets: Record<string, string> = {};
  let settings: StoredSettings = {
    model: "",
    voice: "",
    search: false,
    backendUrl: "",
    keepConnected: false,
    address: "",
  };
  let alerts: Alert[] = [];
  let fire: (alert: Alert) => void = () => {};
  let action: (action: "stop" | "endVoice") => void = () => {};
  const notices: RunningNotice[] = [];
  const state = { foreground: false, wakeLock: false, micOn: false, played: 0 };
  const device: GlassesDevice = {
    now: () => Date.now(),
    wallClock: () => Date.now(),
    timeZone: () => "UTC",
    uuid: () => "ask-1",
    ble: () => glasses,
    health: async () => [],
    hasPermissions: async () => true,
    ignoringBattery: () => false,
    openBatterySettings: async () => {},
    settings: {
      get: () => settings,
      set: (patch) => {
        settings = { ...settings, ...patch };
      },
    },
    secrets: {
      get: (name) => secrets[name] ?? "",
      set: (name, value) => {
        secrets[name] = value;
      },
    },
    notes: { read: () => [], write: () => {} },
    alerts: {
      list: () => [...alerts],
      add: (kind, label, at) => {
        const alert = { id: alerts.length + 1, kind, label, at };
        alerts.push(alert);
        return alert;
      },
      remove: (ids) => {
        alerts = alerts.filter((a) => !ids.includes(a.id));
      },
      rearm: () => {},
      onFire: (listener) => {
        fire = listener;
        return () => {};
      },
    },
    running: {
      start: async (notice) => {
        state.foreground = true;
        notices.push(notice);
      },
      update: (notice) => void notices.push(notice),
      stop: () => {
        state.foreground = false;
      },
      acquireWakeLock: () => {
        state.wakeLock = true;
      },
      releaseWakeLock: () => {
        state.wakeLock = false;
      },
      onAction: (listener) => {
        action = listener;
        return () => {};
      },
    },
    phoneAudio: {
      startMic: () => {
        state.micOn = true;
        return true;
      },
      stopMic: () => {
        state.micOn = false;
      },
      play: () => void state.played++,
      stopSpeaker: () => {},
    },
    speech: { start() {}, ready: () => false, speak() {}, synthesize: async () => null, shutdown() {} },
    wake: { open: async () => {}, reset: async () => {}, accept: async () => null, close: async () => {} },
    openUrl: async () => {},
    setAlarmClock: async () => {},
    fetch: async () => {
      throw new Error("offline");
    },
    openSocket: (url) => {
      const socket = new Socket(url);
      sockets.push(socket);
      return socket;
    },
  };
  return {
    device,
    glasses,
    sockets,
    secrets,
    notices,
    state,
    settings: () => settings,
    alerts: () => alerts,
    fire: () => fire(alerts[0] as Alert),
    press: (name: "stop" | "endVoice") => action(name),
  };
}

const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function connected() {
  const p = phone();
  const controller = new GlassesController(p.device, () => true);
  await controller.attach();
  await controller.connect(null);
  await run(1_000);
  return { ...p, controller };
}

describe("glasses service", () => {
  it("finds the glasses, stays in the foreground and remembers them", async () => {
    const p = await connected();
    const state = await p.controller.getState();
    expect(state).toMatchObject({ running: true, glassesConnected: true, glassesName: "Dani-1", liveState: "off" });
    expect(p.glasses.commands).toEqual(["status", "gate on", "mic on"]);
    expect(p.settings()).toMatchObject({ address: ADDRESS, keepConnected: true });
    expect(p.state).toMatchObject({ foreground: true, wakeLock: true });
    expect(p.notices.at(-1)?.text).toBe("Connected to Dani-1. Press the glasses' button to talk.");
  });

  it("runs a conversation from the glasses' button, with a tool, and ends it on a long press", async () => {
    const p = await connected();
    p.secrets.apiKey = "test-key";
    p.glasses.commands.length = 0;
    p.glasses.say("button down");
    p.glasses.say("button up");
    await run(50);
    expect(p.glasses.commands).toEqual(["mic on", "gate off"]);
    // No paid session before the glasses confirm the gate and send audio.
    expect(p.sockets).toHaveLength(0);
    p.glasses.hear(10);
    expect(p.sockets).toHaveLength(1);
    const socket = p.sockets[0] as Socket;
    socket.onopen?.();
    expect(JSON.stringify(socket.sent[0])).toContain("models/gemini-3.8-live");
    socket.receive({ setupComplete: {} });
    await run(500);
    expect((await p.controller.getState()).liveState).toBe("ready");
    expect(socket.sent.some((m) => "realtimeInput" in m)).toBe(true);

    socket.receive({ toolCall: { functionCalls: [{ id: "1", name: "set_timer", args: { seconds: 600 } }] } });
    await run(10);
    expect(p.alerts()).toHaveLength(1);
    expect(socket.sent.some((m) => "toolResponse" in m)).toBe(true);

    const reply = toBase64(new Uint8Array(24_000));
    socket.receive({ serverContent: { modelTurn: { parts: [{ inlineData: { data: reply } }] } } });
    await run(1_000);
    expect(p.glasses.speakerFrames).toBeGreaterThan(20);

    p.glasses.commands.length = 0;
    p.glasses.say("button down");
    await run(1_600);
    p.glasses.say("button up");
    await run(50);
    expect(socket.closed).toBe(true);
    expect(p.glasses.commands).toEqual(["flush", "gate on", "mic on"]);
    expect((await p.controller.getState()).liveState).toBe("off");
  });

  it("announces a timer on the glasses", async () => {
    const p = await connected();
    p.device.alerts.add("timer", "pasta", 0);
    p.fire();
    await run(1_000);
    expect(p.glasses.speakerFrames).toBe(25); // The half-second chime.
    expect(await p.controller.getLog()).toContain("Your pasta timer is done.");
  });

  it("reconnects after the link drops, and keeps running without the screen", async () => {
    const p = await connected();
    await p.controller.detach();
    p.glasses.drop();
    expect(p.notices.at(-1)?.text).toBe("Looking for your glasses...");
    await run(5_000);
    expect(p.glasses.linked).toBe(true);
    expect(p.state.foreground).toBe(true);
  });

  it("puts the echo gate back and stops everything from the notice", async () => {
    const p = await connected();
    p.glasses.commands.length = 0;
    p.press("stop");
    await run(100);
    // Declining a proposed task first puts the idle microphone state back.
    expect(p.glasses.commands).toEqual(["mic on", "flush", "gate on", "mic off"]);
    expect(p.glasses.linked).toBe(false);
    expect(p.state).toMatchObject({ foreground: false, wakeLock: false });
    expect(p.settings().keepConnected).toBe(false);
    await run(60_000);
    expect(p.glasses.linked).toBe(false);
  });

  it("talks through the phone when no glasses are connected", async () => {
    const p = phone();
    p.secrets.apiKey = "test-key";
    const controller = new GlassesController(p.device, () => true);
    await controller.attach();
    await controller.startLive();
    expect(p.state.micOn).toBe(true);
    const socket = p.sockets[0] as Socket;
    socket.onopen?.();
    socket.receive({ setupComplete: {} });
    socket.receive({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAAAAAAA" } }] } } });
    expect(p.state.played).toBe(1);
    await controller.stopLive();
    expect(p.state.micOn).toBe(false);
  });

  it("connects again after the app was killed, unless the user had disconnected", async () => {
    const p = phone();
    const controller = new GlassesController(p.device, () => true);
    await controller.resume();
    expect(p.state.foreground).toBe(false);
    p.device.settings.set({ keepConnected: true, address: ADDRESS });
    await controller.resume();
    await run(100);
    expect(p.glasses.linked).toBe(true);
    await controller.disconnect();
    await run(100);
    expect(p.state.foreground).toBe(false);
  });

  it("saves secrets without ever returning them", async () => {
    const p = phone();
    const controller = new GlassesController(p.device, () => true);
    await controller.saveSettings({ apiKey: " key ", model: "", voice: "", search: true, backendUrl: "" });
    const state = await controller.getState();
    expect(state).toMatchObject({ hasApiKey: true, model: "gemini-3.8-live", voice: "Puck", search: true });
    expect(JSON.stringify(state)).not.toContain('"key"');
    expect(p.secrets.apiKey).toBe("key");
  });
});

describe("data of the Kotlin module", () => {
  it("is moved to the new stores", () => {
    const p = phone();
    const notes: unknown[] = [];
    migrate(
      {
        apiKey: "a",
        openaiKey: "",
        model: "m",
        search: true,
        keepConnected: true,
        address: ADDRESS,
        notes: '[{"text":"milk","saved":"2027-01-01T10:00"}]',
      },
      { ...p.device, notes: { write: (next) => notes.push(...next) } },
    );
    expect(p.secrets).toEqual({ apiKey: "a" });
    expect(notes).toEqual([{ text: "milk", saved: "2027-01-01T10:00" }]);
    expect(p.settings()).toMatchObject({ model: "m", search: true, keepConnected: true, address: ADDRESS });
  });
});
