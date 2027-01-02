import { mentionsPlaceholder, wholePlaceholder } from "../agent/placeholders";
import type { NativeDash, NativePhoneState, PhoneScreen, Touched } from "./native-module";

const SETTLE_MS = 300;
const SETTLE_MAX_MS = 1500;
const SETTLE_POLL_MS = 50;
const WAIT_MS = 1000;

export interface PhoneState extends NativePhoneState {
  /** Since the vault last typed a secret, or null. */
  sinceFillMs: number | null;
}

/** What drives the phone: it reads and touches the screen. Whether that is safe is decided by callers. */
export interface DashPhone {
  state(): Promise<PhoneState>;
  look(fresh: boolean): Promise<PhoneScreen>;
  touchedAt(x: number, y: number): Promise<Touched | null>;
  screenshot(): Promise<string | null>;
  /** Waits until windows, keyboard and focus have been still for a moment. */
  settle(): Promise<void>;
  /** Runs one action that has already been checked. Coordinates are 0..1000. */
  execute(action: string): Promise<boolean>;
  point(names: string[], xs: number[], ys: number[]): Promise<void>;
  press(cursor: string, index: number): Promise<boolean>;
  leaveCursors(): Promise<void>;
  apps(): Promise<Array<[string, string]>>;
  open(pkg: string): Promise<boolean>;
  type(text: string): Promise<boolean>;
  search(): Promise<boolean>;
  announce(text: string): Promise<void>;
  confirm(message: string): Promise<boolean>;
}

type Params = Record<string, unknown>;

const BACK_KEYS = ["back", "esc", "escape", "browser_back", "browserback", "alt+left"];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `fillSecret` types a saved secret into the focused field, with the vault's own checks. */
export function createPhone(native: NativeDash, fillSecret: (id: string) => Promise<boolean>) {
  let filledAt: number | null = null;

  const click = (x: unknown, y: unknown, long = false) =>
    native.gesture("click", JSON.stringify({ x, y, ...(long && { mouse_button: "right" }) }), null);
  const drag = (x1: unknown, y1: unknown, x2: unknown, y2: unknown) =>
    native.gesture("drag", JSON.stringify({ from_x: x1, from_y: y1, to_x: x2, to_y: y2 }), null);
  const key = (name: string, window: number | null = null) => native.edit(JSON.stringify({ key: name }), null, window);

  async function execute(json: string): Promise<boolean> {
    const action = JSON.parse(json) as Params;
    const { type } = action;
    native.generation(); // throws without a session
    if (type === "wait") {
      await sleep(WAIT_MS);
      return true;
    }
    if (type === "home") return native.global("home", false, null);
    if (type === "system") {
      const command = String(action.command);
      if (["lock", "recents", "notifications", "quickSettings"].includes(command))
        return native.global(command, false, null);
      await native.volume(command === "volumeUp");
      return true;
    }
    const text = type === "inputText" ? String(action.text) : "";
    // A saved secret is typed by the vault, which makes its own checks. The model never sees it.
    const secret = type === "inputText" ? wholePlaceholder(text) : null;
    if (secret !== null) {
      const filled = await fillSecret(secret);
      if (filled) filledAt = performance.now();
      return filled;
    }
    if (!(await native.ready(null))) return false;
    switch (type) {
      case "click":
        return click(action.x, action.y);
      case "longPress":
        return click(action.x, action.y, true);
      case "doubleTap":
        return (await click(action.x, action.y)) && click(action.x, action.y);
      case "drag":
        return drag(action.x1, action.y1, action.x2, action.y2);
      case "scroll": {
        const [width, height] = native.screenSize();
        const dy = Math.trunc((400 * width) / height);
        if (action.direction === "down") return drag(500, 500, 500, 500 - dy);
        if (action.direction === "up") return drag(500, 500, 500, 500 + dy);
        return drag(500, 500, action.direction === "left" ? 300 : 700, 500);
      }
      case "inputText":
        // A placeholder that is not on its own must never be typed as text.
        return !mentionsPlaceholder(text) && native.edit("{}", text, null);
      case "enter":
        return key("enter");
      case "back":
        return native.global("back", true, null);
      default:
        return false;
    }
  }

  /** ChatGPT's own commands, in picture pixels. */
  async function dispatch(method: string, params: Params): Promise<boolean> {
    if (method === "drag" && params.phase === "cancel") {
      await native.cancelGesture(typeof params.gesture_id === "number" ? params.gesture_id : -1);
      return true;
    }
    const window = typeof params.input_window === "number" ? params.input_window : -1;
    if (!(await native.ready(window))) return false;
    // Shortcuts and typing can start an action without moving the pointer.
    if (method === "press_key" || method === "type_text") await native.dismissGreeting();
    try {
      switch (method) {
        case "skydive_label":
          return typeof params.text === "string" && (await native.announce(params.text));
        case "skydive_ink":
          return await native.draw(JSON.stringify(params), window);
        case "type_text":
          return typeof params.text === "string" && (await native.edit(JSON.stringify(params), params.text, window));
        case "press_key": {
          if (typeof params.key !== "string") return false;
          const name = params.key.toLowerCase();
          if (BACK_KEYS.includes(name)) return await native.global("back", true, window);
          if (name === "spotlight") return await native.global("allApps", true, window);
          return await native.edit(JSON.stringify(params), null, window);
        }
        default:
          return await native.gesture(method, JSON.stringify(params), window);
      }
    } catch {
      return false;
    }
  }

  async function settle(): Promise<void> {
    const start = performance.now();
    let seen = native.generation();
    let since = start;
    for (;;) {
      await sleep(SETTLE_POLL_MS);
      const now = performance.now();
      const generation = native.generation();
      if (generation !== seen) {
        seen = generation;
        since = now;
      }
      if (now - start >= SETTLE_MAX_MS || now - since >= SETTLE_MS) return;
    }
  }

  const type = (text: string) => native.edit("{}", text, null).catch(() => false);

  /** In a chat, Enter can send. A search field says that is what its Enter key does. */
  const search = async () => (await native.imeAction()) !== null && key("enter").catch(() => false);

  const phone: DashPhone = {
    async state() {
      const state = await native.state();
      return { ...state, sinceFillMs: filledAt === null ? null : performance.now() - filledAt };
    },
    look: (fresh) => native.look(fresh),
    touchedAt: (x, y) => native.touchedAt(x, y),
    screenshot: () => native.screenshot(),
    settle,
    execute,
    point: (names, xs, ys) => native.point(names, xs, ys),
    press: (cursor, index) => native.press(cursor, index),
    leaveCursors: () => native.leaveCursors(),
    apps: () => native.apps(),
    open: (pkg) => native.open(pkg),
    type,
    search,
    announce: async (text) => {
      await native.announce(text);
    },
    confirm: (message) => native.confirm(message),
  };
  return { phone, dispatch };
}
