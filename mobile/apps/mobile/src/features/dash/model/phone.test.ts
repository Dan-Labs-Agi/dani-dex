import { afterEach, describe, expect, it, vi } from "vitest";
import type { NativeDash } from "./native-module";
import { createPhone } from "./phone";

function setup(ready = true) {
  const native = {
    generation: vi.fn(() => 3),
    screenSize: vi.fn((): [number, number] => [1000, 2000]),
    state: vi.fn(async () => ({ window: 3, locked: false, field: true, app: "com.app" })),
    ready: vi.fn(async () => ready),
    gesture: vi.fn(async () => true),
    cancelGesture: vi.fn(async () => undefined),
    edit: vi.fn(async () => true),
    global: vi.fn(async () => true),
    volume: vi.fn(async () => undefined),
    draw: vi.fn(async () => true),
    dismissGreeting: vi.fn(async () => undefined),
  };
  const fill = vi.fn(async () => true);
  const { phone, dispatch } = createPhone(native as unknown as NativeDash, fill);
  const run = (action: object) => phone.execute(JSON.stringify(action));
  return { native, fill, phone, dispatch, run };
}

afterEach(() => vi.useRealTimers());

describe("phone actions", () => {
  it("fills a lone placeholder through the vault, never as text", async () => {
    const { native, fill, phone, run } = setup();
    expect((await phone.state()).sinceFillMs).toBeNull();
    expect(await run({ type: "inputText", text: " {{vault:wifi}} " })).toBe(true);
    expect(fill).toHaveBeenCalledWith("wifi");
    expect(native.edit).not.toHaveBeenCalled();
    expect((await phone.state()).sinceFillMs).toBeGreaterThanOrEqual(0);
  });

  it("refuses text that mentions a placeholder among other words", async () => {
    const { native, fill, run } = setup();
    expect(await run({ type: "inputText", text: "pass {{ Vault:wifi}}" })).toBe(false);
    expect(fill).not.toHaveBeenCalled();
    expect(native.edit).not.toHaveBeenCalled();
  });

  it("scrolls by a share of the width and holds a long press as a right click", async () => {
    const { native, run } = setup();
    await run({ type: "scroll", direction: "down" });
    expect(native.gesture).toHaveBeenLastCalledWith(
      "drag",
      JSON.stringify({ from_x: 500, from_y: 500, to_x: 500, to_y: 300 }),
      null,
    );
    await run({ type: "longPress", x: 1, y: 2 });
    expect(native.gesture).toHaveBeenLastCalledWith("click", '{"x":1,"y":2,"mouse_button":"right"}', null);
  });

  it("does nothing on a screen Dash may not act on, but can still go home", async () => {
    const { native, run } = setup(false);
    expect(await run({ type: "click", x: 1, y: 1 })).toBe(false);
    expect(native.gesture).not.toHaveBeenCalled();
    await run({ type: "home" });
    expect(native.global).toHaveBeenCalledWith("home", false, null);
  });
});

describe("ChatGPT commands", () => {
  it("refuses a command for a picture that is gone, but always cancels a drag", async () => {
    const { native, dispatch } = setup(false);
    expect(await dispatch("click", { input_window: 2, x: 1, y: 1 })).toBe(false);
    expect(native.ready).toHaveBeenCalledWith(2);
    expect(native.gesture).not.toHaveBeenCalled();
    expect(await dispatch("drag", { phase: "cancel", gesture_id: 7 })).toBe(true);
    expect(native.cancelGesture).toHaveBeenCalledWith(7);
  });

  it("routes keys to Android's buttons or the editor", async () => {
    const { native, dispatch } = setup();
    await dispatch("press_key", { input_window: 3, key: "Escape" });
    expect(native.global).toHaveBeenLastCalledWith("back", true, 3);
    await dispatch("press_key", { input_window: 3, key: "spotlight" });
    expect(native.global).toHaveBeenLastCalledWith("allApps", true, 3);
    await dispatch("press_key", { input_window: 3, key: "ctrl+a" });
    expect(native.edit).toHaveBeenLastCalledWith('{"input_window":3,"key":"ctrl+a"}', null, 3);
    expect(native.dismissGreeting).toHaveBeenCalledTimes(3);
  });
});
