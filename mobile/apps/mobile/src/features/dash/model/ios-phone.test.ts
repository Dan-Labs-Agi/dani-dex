import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TextLine } from "../agent/screen-text";
import { isDashLink } from "./dash-link";
import { createIosDash, type NativeDashIos } from "./ios-phone";
import type { NativeDash } from "./native-module";
import { createPhone } from "./phone";
import { PhoneDriver } from "./phone-driver";

const line = (text: string, left: number, top: number): TextLine => ({
  text,
  left,
  top,
  right: left + 100,
  bottom: top + 20,
});
it("opens the screen from the widget of iOS 16, and from nothing else", () => {
  expect(isDashLink("dani-dex://settings/dash")).toBe(true);
  expect(isDashLink("https://dani.danlab.dev/settings/dash")).toBe(false);
  expect(isDashLink("dani-dex://settings/dash?start=1")).toBe(false);
});

const SETTINGS = [line("Settings", 100, 100), line("Wi-Fi", 100, 200), line("Send", 800, 900)];

/** An iPhone with the rules of the native module: no input without a fresh picture of the same screen. */
function setup(lines = SETTINGS) {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const screen = { window: 3 as number | null, lines, open: true };
  const input = vi.fn();
  const allowed = (window: number | null) =>
    screen.window !== null && screen.window >= 0 && (window === null || window === screen.window);
  const act =
    (name: string) =>
    async (...args: unknown[]) => {
      if (!allowed(args.at(-1) as number | null)) return false;
      input(name, ...args);
      return true;
    };
  const native = {
    addListener: (event: string, listener: (event: unknown) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return { remove() {} };
    },
    window: () => screen.window,
    locked: () => false,
    read: vi.fn(async () => ({ window: screen.window ?? -1, readable: true, locked: false, lines: screen.lines })),
    screenshot: vi.fn(async () => "jpeg"),
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    show: vi.fn(async () => true),
    tap: act("tap"),
    swipe: act("swipe"),
    touch: act("touch"),
    type: act("type"),
    paste: act("paste"),
    key: act("key"),
    apps: vi.fn(async (): Promise<string | null> => null),
    front: vi.fn(async (): Promise<string | null> => null),
    release: vi.fn(async () => undefined),
    open: vi.fn(async () => true),
    confirm: vi.fn(async () => true),
    vaultUnlocked: vi.fn(() => true),
    vaultFill: vi.fn(async () => true),
    chatStart: vi.fn(async () => undefined),
    chatActivate: vi.fn(async () => undefined),
    chatApprove: vi.fn(async () => undefined),
  };
  const dash = createIosDash(native as unknown as NativeDashIos, {
    screen: () => [400, 800],
    words: () => ({ allow: "Allow", deny: "Deny", session: "Dash", fill: (name) => `Type ${name}?` }),
  });
  const { phone, dispatch } = createPhone(
    dash as NativeDash,
    (id) => dash.ios?.vaultFill(id, "blob") as Promise<boolean>,
  );
  const emit = (event: string, value: unknown) => {
    for (const listener of listeners.get(event) ?? []) listener(value);
  };
  const run = (action: object) => phone.execute(JSON.stringify(action));
  return { native, screen, input, dash, phone, dispatch, emit, run };
}

const click = { type: "click", x: 150, y: 210 };

describe("input on iOS", () => {
  it("taps what was read, on the screen that was read", async () => {
    const { phone, run, input, screen } = setup();
    const seen = await phone.look(false);
    expect(seen.elements.map((e) => e.label)).toEqual(["Settings", "Wi-Fi", "Send"]);
    expect(await run(click)).toBe(true);
    expect(input).toHaveBeenCalledWith("tap", 0.15, 0.21, 3);
    input.mockClear();
    screen.window = 4;
    expect(await run(click)).toBe(false);
    expect(await phone.press("a", 1)).toBe(false);
    expect(input).not.toHaveBeenCalled();
  });

  it("refuses everything that touches the phone on a stale picture", async () => {
    const { phone, run, input, screen } = setup();
    await phone.look(false);
    // Native code gives -1 for a picture older than two seconds.
    screen.window = -1;
    for (const action of [
      click,
      { type: "longPress", x: 150, y: 210 },
      { type: "drag", x1: 500, y1: 500, x2: 500, y2: 200 },
      { type: "inputText", text: "hello" },
      { type: "enter" },
      { type: "back" },
    ])
      expect(await run(action), action.type).toBe(false);
    expect(input).not.toHaveBeenCalled();
    expect((await phone.look(false)).window).toBe(-1);
  });

  it("blocks all input and pictures while the owner is asked, so the model can't answer", async () => {
    const { native, phone, run, input } = setup();
    await phone.look(false);
    let answer = (_yes: boolean) => {};
    native.confirm.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const asked = phone.confirm("Send it?");
    for (const action of [
      click,
      { type: "inputText", text: "y" },
      { type: "enter" },
      { type: "home" },
      { type: "back" },
    ])
      expect(await run(action), action.type).toBe(false);
    expect(await phone.open("com.apple.Preferences")).toBe(false);
    expect(await phone.screenshot()).toBeNull();
    expect((await phone.state()).window).toBe(-1);
    expect(await phone.confirm("Another?")).toBe(false);
    expect(native.confirm).toHaveBeenCalledOnce();
    expect(native.confirm).toHaveBeenCalledWith("Send it?", "Allow", "Deny");
    expect(input).not.toHaveBeenCalled();
    answer(true);
    expect(await asked).toBe(true);
    await phone.look(false);
    expect(await run(click)).toBe(true);
  });

  it("does nothing after a no or no answer, and asks about an icon without a name", async () => {
    const { native, phone, input } = setup();
    // Native code answers a question that waited for 60 seconds with no.
    native.confirm.mockResolvedValue(false);
    const driver = new PhoneDriver(phone, { send: vi.fn(), finish: vi.fn() });
    const seen = await phone.look(false);
    const send = { type: "click", x: 850, y: 910 } as const;
    expect(await driver.act(send, "Send it", "Send", seen)).toBe("The owner said no");
    const icon = { type: "click", x: 900, y: 500 } as const;
    expect(await driver.act(icon, "Open the menu", "", seen)).toBe("The owner said no");
    expect(native.confirm).toHaveBeenLastCalledWith(expect.stringContaining("without a name"), "Allow", "Deny");
    expect(input).not.toHaveBeenCalled();
  });

  it("does not type into a password field or drag from an edge", async () => {
    const { phone, run, input } = setup([line("Password", 100, 300)]);
    const seen = await phone.look(false);
    expect(seen.info).toMatchObject({ focusedSecret: true, secretVisible: true });
    expect(await run({ type: "inputText", text: "hunter2" })).toBe(false);
    expect(await run({ type: "drag", x1: 500, y1: 995, x2: 500, y2: 300 })).toBe(false);
    expect(input).not.toHaveBeenCalled();
  });

  it("can't read a screen without text, or open an app that is not in the list", async () => {
    const { phone } = setup([]);
    expect((await phone.look(false)).info).toMatchObject({ readable: false, pkg: null });
    expect(await phone.open("com.example.unlisted")).toBe(false);
  });

  it("presses the buttons of the phone, but not while the owner is asked", async () => {
    const { native, phone, run, input } = setup();
    await phone.look(false);
    const buttons = ["volumeUp", "volumeDown", "lock"];
    for (const command of buttons) expect(await run({ type: "system", command })).toBe(true);
    expect(input.mock.calls).toEqual(buttons.map((name) => ["key", name, null]));
    native.confirm.mockReturnValueOnce(new Promise(() => {}));
    void phone.confirm("Send it?");
    for (const command of buttons) expect(await run({ type: "system", command })).toBe(false);
    expect(input).toHaveBeenCalledTimes(3);
  });

  it("types ASCII with keys and everything else through the clipboard", async () => {
    const { phone, run, input, screen } = setup();
    await phone.look(false);
    expect(await run({ type: "inputText", text: "it’s ok" })).toBe(true);
    expect(input).toHaveBeenLastCalledWith("type", "it's ok", 3);
    for (const text of ["नमस्ते 👋", "one\ntwo"]) {
      expect(await run({ type: "inputText", text })).toBe(true);
      expect(input).toHaveBeenLastCalledWith("paste", text, 3);
    }
    input.mockClear();
    screen.lines = [line("Password", 100, 300)];
    await phone.look(false);
    expect(await run({ type: "inputText", text: "pässwort" })).toBe(false);
    expect(input).not.toHaveBeenCalled();
  });
});

describe("apps on iOS", () => {
  const apps = [
    {
      name: "Notes",
      bundle: "com.apple.mobilenotes",
      path: "/private/var/containers/Bundle/Application/1/MobileNotes.app",
    },
    { name: "Town Bank", bundle: "org.town.mobile", path: "/private/var/containers/Bundle/Application/2/Town.app" },
    {
      name: "PayPal",
      bundle: "com.yourcompany.PPClient",
      path: "/private/var/containers/Bundle/Application/3/PayPal.app",
    },
  ];
  const front = (executable: string, name = "") => JSON.stringify({ executable, name });

  it("opens the apps of the phone, but none for payments", async () => {
    const { native, phone } = setup();
    native.apps.mockResolvedValue(JSON.stringify(apps));
    expect(await phone.apps()).toEqual([["Notes", "com.apple.mobilenotes"]]);
    expect(await phone.open("com.apple.mobilenotes")).toBe(true);
    for (const { bundle } of apps.slice(1)) expect(await phone.open(bundle)).toBe(false);
    expect(native.apps).toHaveBeenCalledOnce();
  });

  it("knows the app in front by its path, its identifier or its executable", async () => {
    const { native, phone } = setup();
    native.apps.mockResolvedValue(JSON.stringify(apps));
    for (const told of [
      front("/var/containers/Bundle/Application/1/MobileNotes.app/MobileNotes"),
      front("", "com.apple.mobilenotes"),
      front("MobileNotes"),
    ]) {
      native.front.mockResolvedValue(told);
      expect((await phone.state()).app).toBe("com.apple.mobilenotes");
    }
    native.front.mockResolvedValue(front("Other", "Other"));
    expect((await phone.look(false)).info.pkg).toBe("ios.unknown");
  });

  it("does nothing in a bank or payment app but leave, whatever its screen says", async () => {
    const { native, phone, run, input } = setup();
    native.apps.mockResolvedValue(JSON.stringify(apps));
    await phone.look(false);
    for (const name of ["Town", "PayPal"]) {
      native.front.mockResolvedValue(front(name));
      for (const action of [click, { type: "inputText", text: "5" }, { type: "enter" }])
        expect(await run(action), action.type).toBe(false);
      expect(await phone.press("a", 1)).toBe(false);
      expect(await phone.screenshot()).toBeNull();
      const driver = new PhoneDriver(phone, { send: vi.fn(), finish: vi.fn() });
      const seen = await phone.look(false);
      expect(await driver.act({ type: "click", x: 150, y: 210 }, "Open", "Wi-Fi", seen)).toContain("payment");
    }
    expect(input).not.toHaveBeenCalled();
    expect(await run({ type: "home" })).toBe(true);
    // After that, iOS tells nothing until the next app, and the bank must not stay in the way.
    native.front.mockResolvedValue(null);
    await phone.look(false);
    expect((await phone.state()).app).toBeNull();
    expect(await run(click)).toBe(true);
  });
});

describe("vault on iOS", () => {
  it("only types a secret after a question that names it", async () => {
    const { native, phone, run } = setup();
    await phone.look(false);
    native.vaultFill.mockResolvedValueOnce(false);
    expect(await run({ type: "inputText", text: "{{vault:wifi}}" })).toBe(false);
    expect((await phone.state()).sinceFillMs).toBeNull();
    expect(await run({ type: "inputText", text: "{{vault:wifi}}" })).toBe(true);
    expect(native.vaultFill).toHaveBeenLastCalledWith("blob", "Type wifi?", "Allow", "Deny");
    expect((await phone.state()).sinceFillMs).not.toBeNull();
  });

  it("has no other way to type one, and none while it is locked or another question is open", async () => {
    const { native, dash, phone } = setup();
    await phone.look(false);
    expect(await dash.vaultFill("wifi", "blob", ["a"])).toBe(false);
    native.vaultUnlocked.mockReturnValueOnce(false);
    expect(await dash.ios?.vaultFill("wifi", "blob")).toBe(false);
    native.confirm.mockReturnValueOnce(new Promise(() => {}));
    void phone.confirm("Send it?");
    expect(await dash.ios?.vaultFill("wifi", "blob")).toBe(false);
    expect(native.vaultFill).not.toHaveBeenCalled();
  });
});

describe("ChatGPT on iOS", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  async function chatting(lines?: TextLine[]) {
    const all = setup(lines);
    await all.dash.chatStart(true);
    await all.dash.chatActivate();
    all.emit("onChat", { type: "frame", value: JSON.stringify({ width: 540, height: 1080 }) });
    await vi.advanceTimersByTimeAsync(400);
    return all;
  }

  it("lets only pictures out that show nothing private", async () => {
    const { native, screen, emit } = await chatting();
    expect(native.chatApprove).toHaveBeenLastCalledWith(3);
    screen.window = 4;
    screen.lines = [line("Enter Passcode", 100, 300)];
    emit("onChat", { type: "interrupt", value: null });
    await vi.advanceTimersByTimeAsync(400);
    expect(native.chatApprove).toHaveBeenLastCalledWith(-1);
    emit("onEnd", { reason: null });
    native.chatApprove.mockClear();
    await vi.advanceTimersByTimeAsync(2000);
    expect(native.chatApprove).not.toHaveBeenCalled();
  });

  it("maps picture pixels, and refuses an old picture, payments and private screens", async () => {
    const { dispatch, input, screen } = await chatting([...SETTINGS, line("Pay", 400, 500)]);
    expect(await dispatch("click", { input_window: 3, x: 81, y: 226, mouse_button: "left" })).toBe(true);
    expect(input).toHaveBeenCalledWith("tap", 0.15, 226 / 1080, 3);
    input.mockClear();
    expect(await dispatch("click", { input_window: 2, x: 81, y: 226 })).toBe(false);
    expect(await dispatch("click", { input_window: 3, x: 240, y: 550 })).toBe(false);
    screen.lines = [line("Enter UPI PIN", 100, 300)];
    await vi.advanceTimersByTimeAsync(1100);
    expect(await dispatch("type_text", { input_window: 3, text: "1234" })).toBe(false);
    expect(input).not.toHaveBeenCalled();
  });

  it("holds a finger down for a drag and lifts it when the screen changes", async () => {
    const { native, dispatch, input, screen } = await chatting();
    const drag = { input_window: 3, gesture_id: 7, x: 270, y: 540 };
    expect(await dispatch("drag", { ...drag, phase: "down" })).toBe(true);
    expect(await dispatch("drag", { ...drag, phase: "move", y: 400 })).toBe(true);
    expect(input).toHaveBeenLastCalledWith("touch", 7, 0.5, 400 / 1080, 1, 3);
    screen.window = 5;
    expect(await dispatch("drag", { ...drag, phase: "up" })).toBe(false);
    await dispatch("drag", { phase: "cancel", gesture_id: 7 });
    expect(native.release).toHaveBeenCalledWith(7);
  });
});
