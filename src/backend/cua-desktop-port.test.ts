import type { DynamicRecord } from "@openbot/contracts/runtime-values";
import { describe, expect, it } from "vitest";
import { type CuaCall, type CuaCallResult, cuaDesktopPort, parseElements, parseWindows } from "./cua-desktop-port";
import { desktopReplayExecutor } from "./teach-desktop-executor";

// Verbatim output of the real driver (v0.52.9) on the Linux VM.
const WINDOWS =
  'Found 5 windows:\n  window_id=14680066 pid=54990 "Discord - Google Chrome" 1200x820+0+0 app=Google-chrome\n  window_id=2097154 pid=112106 "dani-dex" 1200x820+40+80 app=electron\n  window_id=25165826 pid=116081 "dani-dex" 1200x820+80+40 app=electron\n  window_id=50331660 pid=120644 "dani@ubuntu: ~" 484x134+601+58 app=XTerm\n  window_id=39845905 pid=118782 "Welcome to Google Chrome" 440x155+580+372';
const ZENITY_LIST = 'Found 1 windows:\n  window_id=54525957 pid=123821 "Probe Form" 310x330+1285+285 app=zenity';
const ZENITY_STATE =
  'window_id=54525957 pid=123821 elements=7 walk_ms=67 snapshot_id=s00000001\nelement_token for row [N] = s00000001:N (row [1] is "s00000001:1")\n\n- [0] dialog "Probe Form" [actions=[window.close,default.activate]]\n          - label = "Probe Form"\n                - label = "Name"\n                - [1] text box "Name" [actions=[activate]]\n                - label = "Pick"\n                - combo box = "Pick"\n                  - [2] toggle button "Pick" [actions=[click]]\n                          - [3] generic "" [actions=[listitem.scroll-to]]\n                              - label = "a"\n                - label = "City"\n                - [4] text box "City" [actions=[activate]]\n              - label = "demo"\n        - [5] button "Cancel" [actions=[click]]\n          - label = "Cancel"\n        - [6] button "OK" [actions=[click]]\n          - label = "OK"';
const ok = (text: string, extra: Partial<CuaCallResult> = {}): CuaCallResult => ({ text, ...extra });
const UNVERIFIABLE = ok("Clicked element [5] (pid 123821).", { structured: { status: undefined } });

/** A fake driver that answers like the real one and records every call. */
function fake(answers: Record<string, (args: DynamicRecord) => CuaCallResult>) {
  const calls: Array<{ tool: string; args: DynamicRecord }> = [];
  const call: CuaCall = async (tool, args) => {
    calls.push({ tool, args });
    const answer = answers[tool];
    if (!answer) throw new Error(`unexpected tool ${tool}`);
    return answer(args);
  };
  return { calls, call };
}

describe("cua desktop port parsing", () => {
  it("reads the window list with pid and app", () => {
    const windows = parseWindows(WINDOWS);
    expect(windows).toHaveLength(5);
    expect(windows[3]).toEqual({ id: "120644:50331660", title: "dani@ubuntu: ~", app: "XTerm" });
    expect(windows[4]?.app).toBe("");
  });
  it("reads only numbered rows and builds element tokens", () => {
    const rows = parseElements(ZENITY_STATE);
    expect(rows.map((row) => row.id)).toEqual([
      "s00000001:0",
      "s00000001:1",
      "s00000001:2",
      "s00000001:3",
      "s00000001:4",
      "s00000001:5",
      "s00000001:6",
    ]);
    expect(rows[5]).toEqual({ id: "s00000001:5", role: "button", name: "Cancel" });
    expect(rows[1]).toEqual({ id: "s00000001:1", role: "text box", name: "Name" });
  });
});

describe("cua desktop port calls", () => {
  it("finds one window by app and title, and refuses look-alikes", async () => {
    const driver = fake({
      list_windows: (args) =>
        ok(
          args.app
            ? WINDOWS.split("\n")
                .filter((l) => l.includes("electron") || l.startsWith("Found"))
                .join("\n")
            : WINDOWS,
        ),
    });
    const port = cuaDesktopPort(driver.call);
    expect(await port.findWindow("XTerm", "dani@ubuntu: ~")).toBeNull(); // app filter returned no xterm row in this fake
    const two = await port.findWindow("electron", undefined);
    expect(two).toBeNull(); // two electron windows, no title: never guess
    const both = fake({ list_windows: () => ok(WINDOWS) });
    const xterm = await cuaDesktopPort(both.call).findWindow("XTerm", undefined);
    expect(xterm?.id).toBe("120644:50331660");
  });
  it("clicks an element by token and treats an unverifiable effect as sent", async () => {
    const driver = fake({ click: () => UNVERIFIABLE });
    const port = cuaDesktopPort(driver.call);
    await port.click(
      { id: "123821:54525957", app: "zenity", title: "Probe Form" },
      { id: "s00000001:5", role: "button", name: "Cancel" },
      1,
    );
    expect(driver.calls[0]).toEqual({
      tool: "click",
      args: { pid: 123821, window_id: 54525957, element_token: "s00000001:5", count: 1 },
    });
  });
  it("reads the window before a pixel click", async () => {
    const driver = fake({
      get_window_state: () => ok("window_id=1 pid=2 elements=0 snapshot_id=s00000009"),
      click: () => ok("Clicked"),
    });
    await cuaDesktopPort(driver.call).click({ id: "2:1", app: "x", title: "t" }, { x: 10, y: 20 }, 2);
    expect(driver.calls.map((c) => c.tool)).toEqual(["get_window_state", "click"]);
    expect(driver.calls[1]?.args).toEqual({
      pid: 2,
      window_id: 1,
      x: 10,
      y: 20,
      count: 2,
      coordinate_frame: "desktop",
      delivery_mode: "foreground",
    });
  });
  it("types and presses in the foreground, scrolls with pid", async () => {
    const driver = fake({ type_text: () => ok("typed"), press_key: () => ok("pressed"), scroll: () => ok("scrolled") });
    const port = cuaDesktopPort(driver.call);
    const window = { id: "2:1", app: "x", title: "t" };
    await port.type(window, { id: "s00000001:1", role: "text box", name: "Name" }, "hello");
    await port.press(window, "Enter");
    await port.scroll(window, "down");
    expect(driver.calls[0]?.args).toEqual({
      pid: 2,
      window_id: 1,
      text: "hello",
      delivery_mode: "foreground",
      element_token: "s00000001:1",
    });
    expect(driver.calls[1]?.args).toEqual({ pid: 2, window_id: 1, key: "enter", delivery_mode: "foreground" });
    expect(driver.calls[2]?.args).toEqual({ pid: 2, window_id: 1, direction: "down" });
  });
  it("turns a refused token into an error that carries the driver hint", async () => {
    const driver = fake({
      click: () => ({
        text: "element_token s00000001:0 is out of range",
        isError: true,
        structured: {
          status: "refused",
          refusal: { code: "invalid_element_token" },
          hint: "Read it again to get current tokens.",
        },
      }),
    });
    await expect(
      cuaDesktopPort(driver.call).click(
        { id: "2:1", app: "x", title: "t" },
        { id: "s00000001:0", role: "w", name: "n" },
        1,
      ),
    ).rejects.toThrow("invalid_element_token");
  });
});

describe("cua port under the replay executor", () => {
  it("replays a Wayland element using structured window names and element tokens", async () => {
    const driver = fake({
      list_windows: () =>
        ok("", {
          structured: {
            windows: [{ pid: 4566, window_id: 299237377, title: "Backup settings", app_name: "Wayland Backup Demo" }],
          },
        }),
      get_window_state: () =>
        ok("", {
          structured: { elements: [{ role: "check box", label: "Enable daily backup", element_token: "s00000002:1" }] },
        }),
      click: () => UNVERIFIABLE,
    });
    const executor = desktopReplayExecutor(cuaDesktopPort(driver.call));
    const step = {
      index: 0,
      at: 0,
      action: "click" as const,
      app: "Wayland Backup Demo",
      window: "Backup settings",
      target: { role: "check box", label: "Enable daily backup" },
    };
    const handle = await executor.locate(step);
    expect(handle).not.toBeNull();
    await executor.perform(step, handle, undefined);
    expect(driver.calls.at(-1)?.args.element_token).toBe("s00000002:1");
  });

  it("finds Cancel on the real zenity tree by role and name, then clicks its token", async () => {
    const driver = fake({
      list_windows: () => ok(ZENITY_LIST),
      get_window_state: () => ok(ZENITY_STATE),
      click: () => UNVERIFIABLE,
    });
    const executor = desktopReplayExecutor(cuaDesktopPort(driver.call));
    const step = {
      index: 0,
      at: 0,
      action: "click" as const,
      app: "zenity",
      window: "Probe Form",
      target: { role: "button", label: "Cancel" },
    };
    const handle = await executor.locate(step);
    expect(handle).not.toBeNull();
    await executor.perform(step, handle, undefined);
    expect(driver.calls.at(-1)).toEqual({
      tool: "click",
      args: { pid: 123821, window_id: 54525957, element_token: "s00000001:5", count: 1 },
    });
  });
  it("stops when the taught element is not in the tree", async () => {
    const driver = fake({ list_windows: () => ok(ZENITY_LIST), get_window_state: () => ok(ZENITY_STATE) });
    const executor = desktopReplayExecutor(cuaDesktopPort(driver.call));
    const handle = await executor.locate({
      index: 0,
      at: 0,
      action: "click",
      app: "zenity",
      window: "Probe Form",
      target: { role: "button", label: "Submit" },
    });
    expect(handle).toBeNull();
  });
});
