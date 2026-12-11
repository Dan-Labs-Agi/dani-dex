import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { DynamicRecord } from "@openbot/contracts/runtime-values";
import {
  type DriverCall,
  captureWindowFrame,
  driverReplayPort,
  screenshotIn,
  windowAddress,
  windowId,
} from "./teach-desktop-port";
import { TeachFrameStore, recordStepFrame, stepFrameRecorder } from "./teach-frames";
import { TeachTraceStore } from "./teach-trace-store";
import { desktopReplayExecutor, isDesktopTrace, matchElement } from "./teach-desktop-executor";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);

const answer = (structured: DynamicRecord, images: string[] = []): DynamicRecord => ({
  ok: true,
  result: {
    structuredContent: structured,
    content: [
      { type: "text", text: "done" },
      ...images.map((data) => ({ type: "image", mimeType: "image/png", data })),
    ],
  },
});

interface Recorder {
  call: DriverCall;
  calls: Array<{ tool: string; args: DynamicRecord }>;
}

function recorder(replies: Record<string, DynamicRecord | null>): Recorder {
  const calls: Array<{ tool: string; args: DynamicRecord }> = [];
  const call: DriverCall = async (tool, args) => {
    calls.push({ tool, args });
    return replies[tool] ?? null;
  };
  return { call, calls };
}

const windows = answer({
  windows: [
    { pid: 42, window_id: 7, app_name: "Firefox", title: "Inbox - Mozilla Firefox" },
    { pid: 42, window_id: 9, app_name: "Firefox", title: "New Tab" },
    { pid: 77, window_id: 3, app_name: "Terminal", title: "Terminal" },
  ],
});

const state = answer({
  elements: [
    { element_token: "tok-1", role: "AXButton", label: "Send" },
    { element_token: "tok-2", role: "AXTextField", label: "Search" },
  ],
});

const dirs: string[] = [];
async function scratch(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "teach-frames-"));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("window ids", () => {
  it("round-trips a driver window", () => {
    expect(windowAddress(windowId({ pid: 42, windowId: 7 }))).toEqual({ pid: 42, windowId: 7 });
  });

  it("refuses an id it did not make", () => {
    expect(windowAddress("7")).toBeNull();
    expect(windowAddress("a:b")).toBeNull();
    expect(windowAddress("1:2:3")).toBeNull();
  });
});

describe("driverReplayPort", () => {
  it("finds the one window whose app and title match", async () => {
    const { call } = recorder({ list_windows: windows });
    const port = driverReplayPort(call);
    const found = await port.findWindow("firefox", "  inbox -   mozilla firefox ");
    expect(found).toEqual({ id: "42:7", app: "Firefox", title: "Inbox - Mozilla Firefox" });
  });

  it("finds a window whose app the driver names as a plain app field", async () => {
    const { call } = recorder({ list_windows: answer({ windows: [{ pid: 5, window_id: 2, app: "Gedit", title: "notes.txt" }] }) });
    expect(await driverReplayPort(call).findWindow("Gedit", "notes.txt")).toEqual({
      id: "5:2",
      app: "Gedit",
      title: "notes.txt",
    });
  });

  it("does not pick a window when two match", async () => {
    const { call } = recorder({
      list_windows: answer({
        windows: [
          { pid: 1, window_id: 1, app: "Firefox", title: "Inbox" },
          { pid: 2, window_id: 2, app: "Firefox", title: "Inbox" },
        ],
      }),
    });
    expect(await driverReplayPort(call).findWindow("Firefox", "Inbox")).toBeNull();
  });

  it("finds nothing when the driver answers nothing", async () => {
    const { call } = recorder({});
    expect(await driverReplayPort(call).findWindow("Firefox", "Inbox")).toBeNull();
  });

  it("reads the window's elements as the driver names them", async () => {
    const { call, calls } = recorder({ get_window_state: state });
    const elements = await driverReplayPort(call).elements({ id: "42:7", app: "Firefox", title: "Inbox" });
    expect(elements).toEqual([
      { id: "tok-1", role: "AXButton", name: "Send" },
      { id: "tok-2", role: "AXTextField", name: "Search" },
    ]);
    expect(calls[0]?.args).toEqual({
      pid: 42,
      window_id: 7,
      tree_format: "elements",
      max_elements: 2000,
      timeout_ms: 5000,
    });
  });

  it("stops when the driver cut the read short instead of calling the element gone", async () => {
    const cut = answer({ elements: [{ element_token: "tok-1", role: "AXButton", label: "Send" }], elements_complete: false });
    const { call } = recorder({ get_window_state: cut });
    await expect(driverReplayPort(call).elements({ id: "42:7", app: "Firefox", title: "Inbox" })).rejects.toThrow(
      /stopped reading this window before the end/u,
    );
  });

  it("stops when the driver ran out of its walk budget", async () => {
    const cut = answer({ elements: [], truncated: true, truncation_reason: "time_budget" });
    const { call } = recorder({ get_window_state: cut });
    await expect(driverReplayPort(call).elements({ id: "42:7", app: "Firefox", title: "Inbox" })).rejects.toThrow(
      /stopped reading this window before the end/u,
    );
  });

  it("clicks the element token the read handed out", async () => {
    const { call, calls } = recorder({ click: answer({}) });
    await driverReplayPort(call).click({ id: "42:7", app: "Firefox", title: "Inbox" }, { id: "tok-1", role: "button", name: "Send" }, 1);
    expect(calls[0]).toEqual({
      tool: "click",
      args: { pid: 42, window_id: 7, element_token: "tok-1" },
    });
  });

  it("double-clicks a point as a double click", async () => {
    const { call, calls } = recorder({ double_click: answer({}) });
    await driverReplayPort(call).click({ id: "42:7", app: "Firefox", title: "Inbox" }, { x: 12, y: 34 }, 2);
    expect(calls[1]).toEqual({ tool: "double_click", args: { pid: 42, window_id: 7, x: 12, y: 34 } });
  });

  it("reads the window before a pixel click and names the capture it was measured on", async () => {
    const { call, calls } = recorder({ get_window_state: answer({ capture_id: "cap-9" }), click: answer({}) });
    await driverReplayPort(call).click({ id: "42:7", app: "Zenity", title: "Dialog" }, { x: 115, y: 96 }, 1);
    expect(calls.map((one) => one.tool)).toEqual(["get_window_state", "click"]);
    expect(calls[0]?.args).toEqual({ pid: 42, window_id: 7, include_accessibility_tree: false, include_screenshot: true });
    expect(calls[1]?.args).toEqual({ pid: 42, window_id: 7, x: 115, y: 96, capture_id: "cap-9" });
  });

  it("does not report a click the driver refused as done", async () => {
    const refused = {
      ok: true,
      result: {
        isError: true,
        structuredContent: { code: "point_outside_window" },
        content: [{ type: "text", text: "point_outside_window: 838,565 is outside the 164x120 window" }],
      },
    };
    const { call } = recorder({ click: refused });
    await expect(
      driverReplayPort(call).click({ id: "42:7", app: "Zenity", title: "Dialog" }, { x: 838, y: 565 }, 1),
    ).rejects.toThrow("outside the 164x120 window");
  });

  it("stops when the foreground retry is refused too", async () => {
    const refused = {
      ok: true,
      result: { isError: true, structuredContent: { code: "background_unavailable" }, content: [] },
    };
    const call: DriverCall = async () => refused;
    await expect(driverReplayPort(call).press({ id: "42:7", app: "Firefox", title: "Inbox" }, "Return")).rejects.toThrow(
      "background_unavailable",
    );
  });

  it("types into the element when there is one, and into the window when there is not", async () => {
    const { call, calls } = recorder({ type_text: answer({}) });
    const port = driverReplayPort(call);
    const window = { id: "42:7", app: "Firefox", title: "Inbox" };
    await port.type(window, { id: "tok-2", role: "textbox", name: "Search" }, "invoices");
    await port.type(window, null, "plain");
    expect(calls.map((one) => one.args)).toEqual([
      { pid: 42, window_id: 7, element_token: "tok-2", text: "invoices" },
      { pid: 42, window_id: 7, text: "plain" },
    ]);
  });

  it("presses a key in the background and scrolls the window", async () => {
    const { call, calls } = recorder({ press_key: answer({}), scroll: answer({}) });
    const port = driverReplayPort(call);
    const window = { id: "42:7", app: "Firefox", title: "Inbox" };
    await port.press(window, "Return");
    await port.scroll(window, "down");
    expect(calls).toEqual([
      { tool: "press_key", args: { pid: 42, window_id: 7, key: "Return" } },
      { tool: "scroll", args: { pid: 42, window_id: 7, direction: "down" } },
    ]);
  });

  it("retries the same key in the foreground when the background route is refused", async () => {
    const refused = {
      ok: true,
      result: {
        isError: true,
        structuredContent: { code: "background_unavailable", suggestion: 'Retry with delivery_mode:"foreground".' },
        content: [{ type: "text", text: "Background delivery is not available" }],
      },
    };
    const calls: Array<{ tool: string; args: DynamicRecord }> = [];
    const call: DriverCall = async (tool, args) => {
      calls.push({ tool, args });
      return calls.length === 1 ? refused : answer({});
    };
    await driverReplayPort(call).press({ id: "42:7", app: "Firefox", title: "Inbox" }, "Return");
    expect(calls).toEqual([
      { tool: "press_key", args: { pid: 42, window_id: 7, key: "Return" } },
      { tool: "press_key", args: { pid: 42, window_id: 7, key: "Return", delivery_mode: "foreground" } },
    ]);
  });

  it("does not retry a key the driver accepted", async () => {
    const { call, calls } = recorder({ press_key: answer({}) });
    await driverReplayPort(call).press({ id: "42:7", app: "Firefox", title: "Inbox" }, "Tab");
    expect(calls).toHaveLength(1);
  });

  it("retries typing in the foreground when the background route is refused", async () => {
    const refused = {
      ok: true,
      result: { isError: true, structuredContent: { code: "background_unavailable" }, content: [] },
    };
    const calls: Array<{ tool: string; args: DynamicRecord }> = [];
    const call: DriverCall = async (tool, args) => {
      calls.push({ tool, args });
      return calls.length === 1 ? refused : answer({});
    };
    await driverReplayPort(call).type({ id: "42:7", app: "Firefox", title: "Inbox" }, null, "plain");
    expect(calls.map((one) => one.args)).toEqual([
      { pid: 42, window_id: 7, text: "plain" },
      { pid: 42, window_id: 7, text: "plain", delivery_mode: "foreground" },
    ]);
  });
});

describe("replay over the port", () => {
  it("replays a click on a taught element through the driver", async () => {
    const { call, calls } = recorder({ list_windows: windows, get_window_state: state, click: answer({}) });
    const executor = desktopReplayExecutor(driverReplayPort(call));
    const handle = await executor.locate({
      index: 0,
      at: 0,
      action: "click",
      app: "Firefox",
      window: "Inbox - Mozilla Firefox",
      target: { role: "AXButton", label: "Send" },
    });
    expect(handle?.element).toEqual({ id: "tok-1", role: "AXButton", name: "Send" });
    await executor.perform(
      { index: 0, at: 0, action: "click", target: { role: "AXButton", label: "Send" } },
      handle,
      undefined,
    );
    expect(calls.at(-1)).toEqual({ tool: "click", args: { pid: 42, window_id: 7, element_token: "tok-1" } });
  });

  it("stops when the window is gone instead of acting on another one", async () => {
    const { call, calls } = recorder({ list_windows: windows });
    const executor = desktopReplayExecutor(driverReplayPort(call));
    expect(await executor.locate({ index: 0, at: 0, action: "click", app: "Firefox", window: "Drafts" })).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it("stops when two elements answer to the taught name", async () => {
    const twoSends = answer({
      elements: [
        { element_token: "tok-1", role: "AXButton", label: "Send" },
        { element_token: "tok-3", role: "AXButton", label: "Send" },
      ],
    });
    const { call } = recorder({ list_windows: windows, get_window_state: twoSends });
    const executor = desktopReplayExecutor(driverReplayPort(call));
    expect(
      await executor.locate({ index: 0, at: 0, action: "click", app: "Firefox", window: "New Tab", target: { label: "Send" } }),
    ).toBeNull();
  });
});

describe("frames", () => {
  it("reads a screenshot from the driver answer", () => {
    const base64 = PNG.toString("base64");
    expect(screenshotIn(answer({}, [base64]))).toBe(base64);
    expect(screenshotIn(answer({}))).toBeNull();
    expect(screenshotIn(null)).toBeNull();
  });

  it("asks for the picture without the accessibility tree", async () => {
    const base64 = PNG.toString("base64");
    const { call, calls } = recorder({ get_window_state: answer({}, [base64]) });
    expect(await captureWindowFrame(call, { id: "42:7", app: "Firefox", title: "Inbox" })).toBe(base64);
    expect(calls[0]?.args).toEqual({
      pid: 42,
      window_id: 7,
      include_accessibility_tree: false,
      include_screenshot: true,
    });
  });

  it("writes the frame and puts its path on the step", async () => {
    const base64 = PNG.toString("base64");
    const dir = await scratch();
    const store = new TeachTraceStore(join(dir, "traces"));
    const frames = new TeachFrameStore(join(dir, "frames"));
    const trace = await store.start("File the invoices", "Firefox");
    await store.append(trace.id, { action: "click", app: "Firefox", window: "Inbox", target: { label: "Send" } });
    const { call } = recorder({ get_window_state: answer({}, [base64]) });
    const path = await recordStepFrame(
      { call, frames, store },
      trace.id,
      { id: "42:7", app: "Firefox", title: "Inbox" },
    );
    expect(path).toBe(join(dir, "frames", `${trace.id}-0.png`));
    expect((await readFile(path as string)).subarray(0, 8)).toEqual(PNG.subarray(0, 8));
    const saved = await store.get(trace.id);
    expect(saved.steps[0]?.screenshot).toBe(path);
  });

  it("keeps no frame when the driver gives no picture", async () => {
    const dir = await scratch();
    const store = new TeachTraceStore(join(dir, "traces"));
    const frames = new TeachFrameStore(join(dir, "frames"));
    const trace = await store.start("File the invoices");
    await store.append(trace.id, { action: "key", app: "Firefox", window: "Inbox", value: "Return" });
    const { call } = recorder({ get_window_state: answer({}) });
    expect(await recordStepFrame({ call, frames, store }, trace.id, { id: "42:7", app: "Firefox", title: "Inbox" })).toBeNull();
    expect((await store.get(trace.id)).steps[0]?.screenshot).toBeUndefined();
  });

  it("refuses bytes that are not a PNG", async () => {
    const dir = await scratch();
    const frames = new TeachFrameStore(join(dir, "frames"));
    expect(await frames.save("00000000-0000-4000-8000-000000000000", 0, Buffer.from("nope").toString("base64"))).toBeNull();
  });

  it("refuses a trace id it did not make", async () => {
    const dir = await scratch();
    const frames = new TeachFrameStore(join(dir, "frames"));
    expect(await frames.save("../../etc/passwd", 0, PNG.toString("base64"))).toBeNull();
  });
});

describe("matchElement stays strict", () => {
  it("takes the one element with the taught role and name", () => {
    expect(
      matchElement(
        [
          { id: "a", role: "AXButton", name: "Send" },
          { id: "b", role: "AXButton", name: "Send now" },
        ],
        { role: "AXButton", label: "send" },
      ),
    ).toEqual({ id: "a", role: "AXButton", name: "Send" });
  });
});

describe("isDesktopTrace", () => {
  it("is true when the steps name apps and windows and never a page", () => {
    expect(
      isDesktopTrace({
        steps: [
          { index: 0, at: 0, action: "click", app: "Firefox", window: "Inbox", target: { label: "Send" } },
          { index: 1, at: 10, action: "key", value: "Return" },
        ],
      }),
    ).toBe(true);
  });

  it("is false for a browser trace, an empty trace, and a mix", () => {
    expect(isDesktopTrace({ steps: [{ index: 0, at: 0, action: "click", target: { selector: "#send" } }] })).toBe(false);
    expect(isDesktopTrace({ steps: [] })).toBe(false);
    expect(
      isDesktopTrace({
        steps: [
          { index: 0, at: 0, action: "navigate", value: "https://example.com" },
          { index: 1, at: 10, action: "click", app: "Firefox", target: { label: "Send" } },
        ],
      }),
    ).toBe(false);
  });
});

describe("stepFrameRecorder", () => {
  it("finds the step's window and puts its picture on the step", async () => {
    const base64 = PNG.toString("base64");
    const dir = await scratch();
    const store = new TeachTraceStore(join(dir, "traces"));
    const frames = new TeachFrameStore(join(dir, "frames"));
    const trace = await store.start("File the invoices");
    const saved = await store.append(trace.id, {
      action: "click",
      app: "Firefox",
      window: "Inbox - Mozilla Firefox",
      target: { label: "Send" },
    });
    const { call, calls } = recorder({ list_windows: windows, get_window_state: answer({}, [base64]) });
    await stepFrameRecorder({ call, frames, store })(trace.id, saved.steps[0] as never);
    expect(calls.map((one) => one.tool)).toEqual(["list_windows", "get_window_state"]);
    expect((await store.get(trace.id)).steps[0]?.screenshot).toBe(join(dir, "frames", `${trace.id}-0.png`));
  });

  it("keeps no frame for a step with no window, and asks the driver nothing", async () => {
    const dir = await scratch();
    const store = new TeachTraceStore(join(dir, "traces"));
    const frames = new TeachFrameStore(join(dir, "frames"));
    const trace = await store.start("Keys only");
    const saved = await store.append(trace.id, { action: "key", value: "Return" });
    const { call, calls } = recorder({});
    await stepFrameRecorder({ call, frames, store })(trace.id, saved.steps[0] as never);
    expect(calls).toHaveLength(0);
    expect((await store.get(trace.id)).steps[0]?.screenshot).toBeUndefined();
  });

  it("keeps no frame when the window is gone", async () => {
    const dir = await scratch();
    const store = new TeachTraceStore(join(dir, "traces"));
    const frames = new TeachFrameStore(join(dir, "frames"));
    const trace = await store.start("Gone");
    const saved = await store.append(trace.id, { action: "click", app: "Firefox", window: "Drafts", target: { label: "Send" } });
    const { call } = recorder({ list_windows: windows });
    await stepFrameRecorder({ call, frames, store })(trace.id, saved.steps[0] as never);
    expect((await store.get(trace.id)).steps[0]?.screenshot).toBeUndefined();
  });
});
