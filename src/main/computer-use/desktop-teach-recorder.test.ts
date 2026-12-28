import { afterEach, describe, expect, it, vi } from "vitest";
import { type DesktopTeachCall, DesktopTeachRecorder } from "./desktop-teach-recorder";

const WINDOW = {
  window_id: 7,
  pid: 4242,
  z_index: 0,
  is_on_screen: true,
  app_name: "Notes",
  title: "Notes",
};

interface Read {
  elements: { role: string; label: string }[];
  truncated?: boolean;
}

/** A driver that answers list_windows once per screen, and get_window_state from the given script. */
function driver(script: Read[], windows = [WINDOW]) {
  let read = 0;
  const calls: { tool: string; args: Parameters<DesktopTeachCall>[1] }[] = [];
  const call = async (tool: string, args: Parameters<DesktopTeachCall>[1]) => {
    calls.push({ tool, args });
    if (tool === "list_windows") return { structuredContent: { windows } };
    if (tool === "get_window_state") {
      const next = script[Math.min(read, script.length - 1)];
      read += 1;
      return { structuredContent: next };
    }
    throw new Error(`unexpected tool ${tool}`);
  };
  return { call, calls, reads: () => read };
}

const rows = (...names: string[]): Read => ({ elements: names.map((name) => ({ role: "push button", label: name })) });

afterEach(() => {
  vi.useRealTimers();
});

describe("desktop teach recorder", () => {
  it("reads the active X11 window rather than a panel stacked above it", async () => {
    vi.useFakeTimers();
    const panel = { ...WINDOW, window_id: 8, z_index: 1, app_name: "Panel", title: "Dock" };
    const { call, calls } = driver([rows("Done")], [WINDOW, panel]);
    const recorder = new DesktopTeachRecorder({ call, ownPid: 1, activeWindowId: async () => WINDOW.window_id });
    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.find(({ tool }) => tool === "get_window_state")?.args.window_id).toBe(WINDOW.window_id);
    expect(recorder.stop(true)[0]?.title).toBe("Notes");
  });

  it("matches the active Wayland window by process and title without an X11 window ID", async () => {
    vi.useFakeTimers();
    const other = { ...WINDOW, window_id: 8, title: "Another document", z_index: 10 };
    const { call, calls } = driver([rows("Done")], [WINDOW, other]);
    const recorder = new DesktopTeachRecorder({
      call,
      ownPid: 1,
      activeWindow: async () => ({ pid: WINDOW.pid, title: WINDOW.title }),
    });
    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.find(({ tool }) => tool === "get_window_state")?.args.window_id).toBe(WINDOW.window_id);
    expect(recorder.stop(true).map((screen) => screen.title)).toEqual([WINDOW.title]);
  });

  it("records the front window when the session cannot name the active one", async () => {
    vi.useFakeTimers();
    const front = { ...WINDOW, window_id: 8, title: "Report", z_index: 10 };
    const { call } = driver([rows("Done")], [WINDOW, front]);
    const recorder = new DesktopTeachRecorder({
      call,
      ownPid: 1,
      pollMs: 1_000,
      now: () => 5_000,
      activeWindow: async () => null,
    });
    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(recorder.stop(true).map((screen) => screen.title)).toEqual(["Report"]);
  });

  it("keeps one screen per change and nothing for a poll that saw the same screen", async () => {
    vi.useFakeTimers();
    const { call } = driver([rows("Compose"), rows("Compose"), rows("Send")]);
    const recorder = new DesktopTeachRecorder({ call, ownPid: 1, pollMs: 1_000, now: () => 5_000 });

    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(recorder.isRecording()).toBe(true);

    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(1_000);

    const screens = recorder.stop(true);
    expect(screens.map((screen) => screen.rows.map((row) => row.name))).toEqual([["Compose"], ["Send"]]);
    expect(screens[0]).toMatchObject({ app: "Notes", title: "Notes", at: 5_000 });
  });

  it("drops a partial accessibility walk instead of recording elements as gone", async () => {
    vi.useFakeTimers();
    const { call } = driver([{ elements: [], truncated: true }, rows("Send")]);
    const recorder = new DesktopTeachRecorder({ call, ownPid: 1, pollMs: 1_000, now: () => 5_000 });

    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(recorder.isRecording()).toBe(true);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(recorder.stop(true).map((screen) => screen.rows.map((row) => row.name))).toEqual([["Send"]]);
  });

  it("gives the screens only to a save, and starts empty after a stop", async () => {
    vi.useFakeTimers();
    const { call } = driver([rows("Compose")]);
    const recorder = new DesktopTeachRecorder({ call, ownPid: 1, pollMs: 1_000, now: () => 5_000 });

    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(recorder.stop(false)).toEqual([]);
    expect(recorder.isRecording()).toBe(false);
    expect(recorder.stop(true)).toEqual([]);

    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(recorder.stop(true).map((screen) => screen.rows.map((row) => row.name))).toEqual([["Compose"]]);
  });

  it("reads a field's label and never its value", async () => {
    vi.useFakeTimers();
    const { call, calls } = driver([
      {
        elements: [
          { role: "entry", label: "To" },
          { role: "push button", label: "Send" },
        ],
      },
    ]);
    const recorder = new DesktopTeachRecorder({ call, ownPid: 1, pollMs: 1_000, now: () => 5_000 });

    recorder.start();
    await vi.advanceTimersByTimeAsync(0);
    const screens = recorder.stop(true);

    expect(screens[0]?.rows).toEqual([
      { role: "entry", name: "To" },
      { role: "push button", name: "Send" },
    ]);
    const read = calls.find((entry) => entry.tool === "get_window_state");
    expect(read?.args).toMatchObject({ tree_format: "elements", include_screenshot: false });
  });
});
