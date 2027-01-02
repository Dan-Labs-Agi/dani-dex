import { sensitivity, VAULT_HOLD_MS } from "../agent/cloud-gate";
import { centerX, centerY, type Element, element } from "../agent/elements";
import { isPaymentApp, opensPayments } from "../agent/payment-guard";
import { classifyRisk } from "../agent/risk-classifier";
import { type ScreenInfo, screenInfo } from "../agent/screen-info";
import { keyboardOn, showsSecretField, type TextLine, textAt } from "../agent/screen-text";
import { typeable } from "../agent/typeable";
import { type FrontApp, findFront, IOS_APPS, type IosApp, installedApps } from "./ios-apps";
import type { ChatEvent, NativeDash, PhoneScreen } from "./native-module";

/** The connection to the phone, with the names of `modules/dash/ios/PhoneControlling.swift`. */
export interface ControlState {
  state: string;
  /** The pairing code, or the name of the problem. */
  detail: string | null;
}

export interface Reading {
  window: number;
  readable: boolean;
  locked: boolean;
  lines: TextLine[];
}

/**
 * The iOS calls in `modules/dash`. Places are fractions of the screen. A `window` is the number of the
 * screen that an input answers, and the call refuses when another one is up. Native code also refuses
 * every input on a picture older than two seconds, and while the owner is asked something.
 */
export interface NativeDashIos {
  addListener: NativeDash["addListener"];
  isSupported(): boolean;
  isEnabled(): boolean;
  hasStartRequest(): boolean;
  takeStartRequest(): boolean;
  askMicrophone(): Promise<boolean>;
  startAudio(rate: number): Promise<void>;
  playAudio(data: string): void;
  hushAudio(): void;
  stopAudio(): void;
  startSignIn(): Promise<void>;
  stopSignIn(): Promise<void>;
  /** `known`: the setup was finished once. */
  controlState(): Promise<ControlState & { known: boolean }>;
  connectControl(pairing: boolean): Promise<void>;
  disconnectControl(): Promise<void>;
  start(subtitle: string): Promise<void>;
  stop(): Promise<void>;
  /** Null without a session, -1 while Dash may not act. */
  window(): number | null;
  locked(): boolean;
  show(text: string): Promise<boolean>;
  setSecure(secure: boolean): void;
  read(fresh: boolean): Promise<Reading>;
  screenshot(): Promise<string | null>;
  tap(x: number, y: number, window: number | null): Promise<boolean>;
  swipe(path: number[], duration: number, rest: number, window: number | null): Promise<boolean>;
  touch(id: number, x: number, y: number, phase: number, window: number | null): Promise<boolean>;
  release(id: number): Promise<void>;
  type(text: string, window: number | null): Promise<boolean>;
  /** Any text, through the clipboard. */
  paste(text: string, window: number | null): Promise<boolean>;
  key(name: string, window: number | null): Promise<boolean>;
  /** JSON of the installed apps and of the app in front. Null when iOS does not tell. */
  apps(): Promise<string | null>;
  front(): Promise<string | null>;
  open(bundle: string): Promise<boolean>;
  confirm(message: string, allow: string, deny: string): Promise<boolean>;
  vaultUnlocked(): boolean;
  vaultUnlock(reason: string): Promise<boolean>;
  vaultSeal(value: string): string | null;
  vaultFill(blob: string, message: string, allow: string, deny: string): Promise<boolean>;
  chatStart(voice: boolean): Promise<void>;
  chatAnswer(sdp: string): Promise<void>;
  chatSend(message: string): Promise<void>;
  chatActivate(): Promise<void>;
  /** Only the pictures of this screen may leave the phone. */
  chatApprove(window: number): Promise<void>;
}

/** What only iOS has. */
export interface IosDash {
  controlState(): Promise<ControlState & { known: boolean }>;
  connectControl(pairing: boolean): Promise<void>;
  disconnectControl(): Promise<void>;
  askMicrophone(): Promise<boolean>;
  vaultUnlock(reason: string): Promise<boolean>;
  /** Types a secret after the owner allowed this one time. The question names `label`. */
  vaultFill(label: string, blob: string): Promise<boolean>;
}

/** What the facade needs from the rest of the app. */
export interface IosSurroundings {
  /** The size of the screen in portrait. */
  screen(): [number, number];
  /** Texts for the owner, in their language. */
  words(): { allow: string; deny: string; session: string; fill(label: string): string };
}

/** When it is not known which app is in front. Never null, which would mean that nothing can be checked. */
export const UNKNOWN_APP = "ios.unknown";

/** Stands for every payment app and bank. It is in `PAYMENT_PACKAGES`. */
const PAYMENT_APP = "com.apple.Passbook";

const FULL = 1000;
/** After a tap, a field may have the cursor without a keyboard on the screen. */
const CURSOR_MS = 500;
const JUDGE_MS = 300;
const JUDGED_MS = 1000;
const LONG_PRESS_MS = 600;
const DRAG_MS = 200;
/** A drag from an edge is a gesture of iOS: it leaves the app, which the checks would not notice. */
const EDGE_TOP = 45;
const EDGE_BOTTOM = 965;
const EDGE_SIDE = 12;

/** Gestures of iOS in fractions, the time they take and how long the finger rests at the end. */
const SYSTEM: Record<string, [number[], number, number]> = {
  back: [[0.001, 0.5, 0.75, 0.5], 250, 0],
  recents: [[0.5, 0.995, 0.5, 0.6], 400, 600],
  notifications: [[0.3, 0.001, 0.3, 0.7], 300, 0],
  quickSettings: [[0.95, 0.001, 0.95, 0.5], 300, 0],
};

const KEYS: Record<string, string> = { enter: "enter", return: "enter", backspace: "backspace", tab: "tab" };
const SELECT_ALL = ["ctrl+a", "cmd+a", "command+a", "meta+a"];
const PHASES = ["down", "move", "up"];

type Params = Record<string, unknown>;
type Point = [number, number];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : -1);

/** What the safety checks know about a screen of text. */
export function textScreen({ lines, readable, locked }: Reading, app: string | null): ScreenInfo {
  const known = readable && lines.length > 0;
  const keyboard = keyboardOn(lines);
  return screenInfo(
    known ? (app ?? UNKNOWN_APP) : null,
    lines.map((line) => line.text),
    {
      readable: known,
      locked,
      focusedSecret: showsSecretField(lines),
      textOnly: { searches: keyboard?.enter != null },
    },
  );
}

/** Every line of text can be a button. The keys of the keyboard are left out: typing has its own call. */
export function textElements(lines: readonly TextLine[]): Element[] {
  const top = keyboardOn(lines)?.top ?? FULL + 1;
  return lines
    .filter((line) => line.top < top)
    .map((line) =>
      element(line.text, Math.round(line.left), Math.round(line.top), Math.round(line.right), Math.round(line.bottom)),
    );
}

/** The calls of the Android module, made from what iOS has. */
export function createIosDash(module: NativeDashIos, around: IosSurroundings): NativeDash {
  /** The owner is asked something, so nothing may touch the phone. */
  let asking = false;
  let reading: Reading | null = null;
  let elements: Element[] = [];
  /** The app in front, or else the one that Dash opened last. */
  let app: string | null = null;
  let installed: Promise<IosApp[] | null> | null = null;
  /** `app` comes from iOS, so it ends when iOS stops telling. */
  let told = false;
  let tappedAt: number | null = null;
  let filledAt: number | null = null;
  /** The size of the video picture, which ChatGPT's coordinates use. */
  let picture: [number, number] | null = null;
  let judged: { window: number; time: number; allowed: boolean } | null = null;
  let judging: ReturnType<typeof setInterval> | null = null;

  const current = () => (asking ? -1 : (module.window() ?? -1));

  function reset(): void {
    if (judging) clearInterval(judging);
    judging = null;
    judged = null;
    reading = null;
    elements = [];
    app = null;
    installed = null;
    told = false;
    tappedAt = null;
    picture = null;
  }

  function installedOnce(): Promise<IosApp[] | null> {
    installed ??= module.apps().then(installedApps, () => null);
    return installed;
  }

  /** Whether an app for payments is in front. Dash does nothing there but leave. */
  async function paying(): Promise<boolean> {
    const front: FrontApp | null = findFront(await module.front().catch(() => null), await installedOnce());
    if (!front && told) app = null;
    told = front !== null;
    if (!front) return false;
    app = front.bundle ?? UNKNOWN_APP;
    if (!isPaymentApp(app, front.name)) return false;
    // The shared checks stop on this one, also for a bank that they do not list.
    app = PAYMENT_APP;
    return true;
  }

  async function read(): Promise<Reading> {
    await paying();
    const next = await module.read(true);
    reading = asking ? { ...next, window: -1 } : next;
    elements = textElements(reading.lines);
    return reading;
  }

  /** The screen that an input answers, or null when it is not up any more. */
  async function target(window: number | null): Promise<number | null> {
    if (await paying()) return null;
    const now = current();
    const wanted = window ?? reading?.window ?? -1;
    return now >= 0 && wanted === now ? now : null;
  }

  async function tap(at: Point, window: number | null): Promise<boolean> {
    const screen = await target(window);
    if (screen === null) return false;
    const done = await module.tap(at[0], at[1], screen);
    tappedAt = performance.now();
    return done;
  }

  const onKeyboard = ([, y]: Point) => y * FULL >= (keyboardOn(reading?.lines ?? [])?.top ?? FULL + 1);

  /** Android refuses these screens by their app and fields. Here the text of the screen decides. */
  async function safe(window: number): Promise<boolean> {
    const now = performance.now();
    if (filledAt !== null && now - filledAt < VAULT_HOLD_MS) return false;
    if (judged?.window === window && now - judged.time < JUDGED_MS) return judged.allowed;
    const seen = await read();
    const allowed = seen.window === window && sensitivity(textScreen(seen, app)) === "notSensitive";
    judged = { window, time: performance.now(), allowed };
    return allowed;
  }

  async function watch(): Promise<void> {
    const window = current();
    const allowed = window >= 0 && (await safe(window).catch(() => false));
    await module.chatApprove(allowed ? window : -1);
  }

  async function touchedAt(x: number, y: number) {
    const seen = reading && reading.window >= 0 && reading.window === current() ? reading : await read();
    if (seen.window < 0) return null;
    return { label: textAt(seen.lines, x, y), place: "button" as const };
  }

  async function gesture(method: string, json: string, window: number | null): Promise<boolean> {
    const params = JSON.parse(json) as Params;
    const [width, height] = window === null ? [FULL, FULL] : (picture ?? [0, 0]);
    const point = (x: unknown, y: unknown): Point | null => {
      const at: Point = [number(x) / width, number(y) / height];
      // The edge of 1000 counts as the last point on the screen.
      if (window === null) for (const i of [0, 1] as const) if (at[i] === 1) at[i] = 0.999;
      return at.every((part) => part >= 0 && part < 1) ? at : null;
    };
    const from = point(params.x ?? params.from_x, params.y ?? params.from_y);
    if (!from) return false;
    const fromEdge =
      from[1] * FULL < EDGE_TOP ||
      from[1] * FULL > EDGE_BOTTOM ||
      from[0] * FULL < EDGE_SIDE ||
      from[0] * FULL > FULL - EDGE_SIDE;
    if (method === "skydive_cursor") return (await target(window)) !== null;
    if (method === "click") {
      if (onKeyboard(from)) return false;
      if (window !== null) {
        const label = (await touchedAt(from[0] * FULL, from[1] * FULL))?.label ?? null;
        if (label !== null && (opensPayments(label) || classifyRisk(label, "").level === "payment")) return false;
      }
      if (params.mouse_button !== "right") return tap(from, window);
      const screen = await target(window);
      return screen !== null && module.swipe([...from, ...from], LONG_PRESS_MS, 0, screen);
    }
    if (method !== "drag") return false;
    const screen = await target(window);
    if (params.phase !== undefined) {
      const phase = PHASES.indexOf(String(params.phase));
      const id = number(params.gesture_id);
      if (phase < 0 || id <= 0 || (phase === 0 && (fromEdge || onKeyboard(from)))) return false;
      if (screen === null) {
        await module.release(id);
        return false;
      }
      return module.touch(id, from[0], from[1], phase, screen);
    }
    const to = point(params.to_x, params.to_y);
    if (!to || fromEdge || onKeyboard(from) || screen === null) return false;
    return module.swipe([...from, ...to], DRAG_MS, 0, screen);
  }

  async function edit(json: string, text: string | null, window: number | null): Promise<boolean> {
    const params = JSON.parse(json) as Params;
    // iOS does not tell what is selected in a field.
    if (params.require_selection === true) return false;
    const screen = await target(window);
    if (screen === null) return false;
    const key = String(params.key ?? "").toLowerCase();
    // Without a field, this would select all photos or messages.
    if (text === null && SELECT_ALL.includes(key)) return hasField() && module.key("selectAll", screen);
    const typed = text ?? (key === "space" ? " " : /^[a-z0-9]$/.test(key) ? String(params.key) : null);
    if (typed === null) return key in KEYS && module.key(KEYS[key] as string, screen);
    if (!typed || showsSecretField(reading?.lines ?? [])) return false;
    const plain = typeable(typed);
    return plain === null ? module.paste(typed, screen) : module.type(plain, screen);
  }

  async function global(name: string, check: boolean, window: number | null): Promise<boolean> {
    if (asking || (check && current() < 0) || (window !== null && (await target(window)) === null)) return false;
    if (name === "lock") return module.key("lock", null);
    if (name === "home" || name === "allApps") {
      app = null;
      tappedAt = null;
      if (!(await module.key("home", null))) return false;
      if (name === "home") return true;
      // Spotlight, from the Home Screen.
      await sleep(CURSOR_MS);
      return !asking && module.swipe([0.5, 0.35, 0.5, 0.65], DRAG_MS, 0, null);
    }
    const move = SYSTEM[name];
    if (!move) return false;
    if (name !== "back") app = null;
    return module.swipe(...move, window);
  }

  async function ask(question: () => Promise<boolean>): Promise<boolean> {
    if (asking) return false;
    asking = true;
    try {
      return await question();
    } finally {
      asking = false;
    }
  }

  module.addListener("onEnd", reset);
  module.addListener("onChat", ({ type, value }: ChatEvent) => {
    if (type === "interrupt") judged = null;
    if (type !== "frame" || value === null) return;
    const { width, height } = JSON.parse(value) as { width: number; height: number };
    picture = [width, height];
  });

  return {
    isSupported: () => module.isSupported(),
    isEnabled: () => module.isEnabled(),
    openSettings() {},
    takeStartRequest: () => module.takeStartRequest(),
    hasStartRequest: () => module.hasStartRequest(),
    addWidget: () => false,
    addTile: async () => false,
    setScreenSecure: async (secure) => module.setSecure(secure),
    addListener: module.addListener.bind(module),
    startAudio: (rate) => module.startAudio(rate),
    playAudio: (data) => module.playAudio(data),
    hushAudio: () => module.hushAudio(),
    stopAudio: () => module.stopAudio(),
    startSignIn: () => module.startSignIn(),
    stopSignIn: () => module.stopSignIn(),
    legacyChatSession: () => null,
    forgetLegacyChatSession() {},
    legacyVault: () => null,
    forgetLegacyVault() {},
    vaultUnlocked: () => module.vaultUnlocked(),
    vaultSeal: (value) => module.vaultSeal(value),
    // A secret is only typed through `ios.vaultFill`, whose question names it.
    vaultFill: async () => false,

    async start() {
      reset();
      await module.start(around.words().session);
      void installedOnce();
    },
    async stop() {
      reset();
      await module.stop();
    },
    connected: async () => undefined,
    async chatStart(voice) {
      reset();
      await module.start(around.words().session);
      await module.chatStart(voice);
      return true;
    },
    chatAnswer: (sdp) => module.chatAnswer(sdp),
    chatSend: (message) => module.chatSend(message),
    async chatActivate() {
      await module.chatActivate();
      if (judging) clearInterval(judging);
      let busy = false;
      judging = setInterval(() => {
        if (busy) return;
        busy = true;
        void watch()
          .catch(() => undefined)
          .finally(() => {
            busy = false;
          });
      }, JUDGE_MS);
    },

    generation() {
      const window = module.window();
      if (window === null) throw new Error("Dash is not running");
      return asking ? -1 : window;
    },
    screenSize: () => around.screen(),
    async state() {
      await paying();
      return { window: current(), locked: module.locked(), field: hasField(), app };
    },
    async look(): Promise<PhoneScreen> {
      const seen = await read();
      return { window: seen.window, field: hasField(), elements, info: textScreen(seen, app) };
    },
    touchedAt,
    screenshot: async () => (asking || (await paying()) ? null : module.screenshot()),
    async ready(window) {
      if (window === null) return current() >= 0;
      return picture !== null && current() === window && (await safe(window)) && current() === window;
    },
    gesture,
    cancelGesture: (id) => module.release(id),
    edit,
    async imeAction() {
      return keyboardOn((await read()).lines)?.enter ?? null;
    },
    global,
    volume: async (up) => !asking && module.key(up ? "volumeUp" : "volumeDown", null),
    draw: async () => false,
    dismissGreeting: async () => undefined,
    announce: (text) => module.show(text),
    point: async () => undefined,
    async press(_cursor, index) {
      const wanted = elements[index];
      return wanted ? tap([centerX(wanted) / FULL, centerY(wanted) / FULL], null) : false;
    },
    leaveCursors: async () => undefined,
    apps: openable,
    async open(bundle) {
      if (asking || !(await openable()).some(([, known]) => known === bundle)) return false;
      const opened = await module.open(bundle);
      app = opened ? bundle : null;
      tappedAt = null;
      return opened;
    },
    confirm: (message) => {
      const { allow, deny } = around.words();
      return ask(() => module.confirm(message, allow, deny));
    },

    ios: {
      controlState: () => module.controlState(),
      connectControl: (pairing) => module.connectControl(pairing),
      disconnectControl: () => module.disconnectControl(),
      askMicrophone: () => module.askMicrophone(),
      vaultUnlock: (reason) => module.vaultUnlock(reason),
      async vaultFill(label, blob) {
        if ((await target(null)) === null || !module.vaultUnlocked()) return false;
        const { allow, deny, fill } = around.words();
        const filled = await ask(() => module.vaultFill(blob, fill(label), allow, deny));
        if (filled) filledAt = performance.now();
        judged = null;
        return filled;
      },
    },
  };

  /** Apps for payments are for the owner to open. */
  async function openable(): Promise<Array<[string, string]>> {
    const found = await installedOnce();
    if (!found) return IOS_APPS.map(([name, bundle]) => [name, bundle]);
    return found.filter(({ name, bundle }) => !isPaymentApp(bundle, name)).map(({ name, bundle }) => [name, bundle]);
  }

  function hasField(): boolean {
    if (keyboardOn(reading?.lines ?? [])) return true;
    return tappedAt !== null && performance.now() - tappedAt >= CURSOR_MS;
  }
}
