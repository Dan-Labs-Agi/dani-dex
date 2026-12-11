import { type DynamicRecord, isDynamicRecord } from "@openbot/contracts/runtime-values";
import type { DesktopElement, DesktopReplayPort, DesktopWindow } from "./teach-desktop-executor";

/** One driver tool call: the tool name and its arguments, answering with the driver's whole reply. */
export type DriverCall = (tool: string, args: DynamicRecord) => Promise<DynamicRecord | null>;

/** A window id the driver understands, carried as one string: "pid:window_id". */
export function windowId(window: { pid: number; windowId: number }): string {
  return `${window.pid}:${window.windowId}`;
}

/** The pid and window_id behind a taught window id. Null when the id did not come from this port. */
export function windowAddress(id: string): { pid: number; windowId: number } | null {
  const parts = id.split(":");
  const pid = parts[0];
  const window = parts[1];
  if (parts.length !== 2 || !/^\d+$/u.test(pid ?? "") || !/^\d+$/u.test(window ?? "")) return null;
  return { pid: Number(pid), windowId: Number(window) };
}

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** The driver's structured answer: the record it put beside the human-readable content. */
export function structuredIn(answer: DynamicRecord | null): DynamicRecord | null {
  if (!answer) return null;
  if (answer.ok !== true) return null;
  const result = isDynamicRecord(answer.result) ? answer.result : null;
  if (result) return isDynamicRecord(result.structuredContent) ? result.structuredContent : null;
  return answer;
}

/** A read the driver cuts at its own cap would hide a taught control, so ask well above its default of 250. */
const MAX_ELEMENTS = 2000;

/** The driver's own walk budget for a big window. Its default of one second is what large apps blow through. */
const READ_BUDGET_MS = 5000;

/**
 * The driver's own name for a surface with no focus-free input route. Its guide says to retry only the refused
 * action in the foreground, so the port reads the refusal instead of guessing from a message.
 */
export function backgroundUnavailable(answer: DynamicRecord | null): boolean {
  const result = answer && isDynamicRecord(answer.result) ? answer.result : null;
  if (!result || result.isError !== true) return false;
  const structured = isDynamicRecord(result.structuredContent) ? result.structuredContent : null;
  return structured?.code === "background_unavailable";
}

/**
 * What the driver said when it refused an action. Null when it did not refuse. A refused click is not a click: read
 * as done, it turns a step that never happened into a replay that claims it did.
 */
export function driverRefusal(answer: DynamicRecord | null): string | null {
  const result = answer && isDynamicRecord(answer.result) ? answer.result : null;
  if (!result || result.isError !== true) return null;
  const content = result.content;
  if (Array.isArray(content)) {
    for (const item of content) {
      if (isDynamicRecord(item) && typeof item.text === "string" && item.text.trim() !== "") return item.text.trim();
    }
  }
  const structured = isDynamicRecord(result.structuredContent) ? result.structuredContent : null;
  return typeof structured?.code === "string" ? structured.code : "The desktop driver refused the action.";
}

function sameText(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return false;
  const normalize = (value: string) => value.trim().replace(/\s+/gu, " ").toLowerCase();
  return normalize(a) === normalize(b);
}

interface DriverWindow {
  pid: number;
  windowId: number;
  app?: string;
  title?: string;
}

function windowsIn(answer: DynamicRecord | null): DriverWindow[] {
  const list = structuredIn(answer)?.windows;
  if (!Array.isArray(list)) return [];
  const windows: DriverWindow[] = [];
  for (const entry of list) {
    if (!isDynamicRecord(entry)) continue;
    const pid = entry.pid;
    const id = entry.window_id;
    if (typeof pid !== "number" || typeof id !== "number") continue;
    const app = text(entry.app) ?? text(entry.app_name) ?? text(entry.process_name);
    const title = text(entry.title) ?? text(entry.window_title);
    windows.push({ pid, windowId: id, ...(app ? { app } : {}), ...(title ? { title } : {}) });
  }
  return windows;
}

function elementsIn(answer: DynamicRecord | null): DesktopElement[] {
  const structured = structuredIn(answer);
  const list = structured?.elements;
  if (!Array.isArray(list)) return [];
  // A read the driver cut short is not the whole window: an element missing from it may still be there. Replay
  // stops and says the read was short, so a truncated list never reads as a control that has gone away.
  if (structured?.elements_complete === false || structured?.truncated === true)
    throw new Error(
      "The desktop driver stopped reading this window before the end, so a control missing from the read cannot be called gone. Nothing was clicked.",
    );
  const elements: DesktopElement[] = [];
  for (const entry of list) {
    if (!isDynamicRecord(entry)) continue;
    const id = text(entry.element_token);
    if (!id) continue;
    const role = text(entry.role) ?? "";
    const name = text(entry.label) ?? text(entry.name) ?? text(entry.text) ?? "";
    elements.push({ id, role, name });
  }
  return elements;
}

/**
 * The replay port on the real desktop driver. Every read is fresh: the driver's element tokens belong to the
 * read that handed them out, so a step never acts on a token from an earlier step.
 */
export function driverReplayPort(call: DriverCall): DesktopReplayPort {
  const address = (window: DesktopWindow) => {
    const found = windowAddress(window.id);
    if (!found) throw new Error("That window did not come from the desktop driver.");
    return found;
  };
  // The driver delivers in the background and names the surfaces that cannot take it. Its guide says to retry
  // only the refused action in the foreground, so the keyboard follows that ladder instead of pinning it.
  const keyboard = async (tool: string, args: DynamicRecord, window: DesktopWindow): Promise<void> => {
    const { pid, windowId: id } = address(window);
    const answer = await call(tool, { pid, window_id: id, ...args });
    if (backgroundUnavailable(answer)) {
      const foreground = await call(tool, { pid, window_id: id, ...args, delivery_mode: "foreground" });
      const refusal = driverRefusal(foreground);
      if (refusal) throw new Error(`The desktop driver refused to ${tool}: ${refusal}`);
      return;
    }
    const refusal = driverRefusal(answer);
    if (refusal) throw new Error(`The desktop driver refused to ${tool}: ${refusal}`);
  };
  return {
    async findWindow(app: string | undefined, title: string | undefined): Promise<DesktopWindow | null> {
      const found = windowsIn(await call("list_windows", {}));
      // A window is the one whose app and title both match what was taught. Two matches is not a choice this
      // port may make: replay never picks between look-alikes, and never takes another window for the right one.
      const matches = found.filter(
        (candidate) =>
          (app === undefined || sameText(candidate.app, app)) && (title === undefined || sameText(candidate.title, title)),
      );
      const one = matches.length === 1 ? matches[0] : undefined;
      if (!one) return null;
      return { id: windowId(one), app: one.app ?? app ?? "", title: one.title ?? title ?? "" };
    },
    async elements(window: DesktopWindow): Promise<readonly DesktopElement[]> {
      const { pid, windowId: id } = address(window);
      return elementsIn(
        await call("get_window_state", {
          pid,
          window_id: id,
          tree_format: "elements",
          max_elements: MAX_ELEMENTS,
          timeout_ms: READ_BUDGET_MS,
        }),
      );
    },
    async click(window: DesktopWindow, at: DesktopElement | { x: number; y: number }, clickCount: number): Promise<void> {
      const { pid, windowId: id } = address(window);
      const tool = clickCount > 1 ? "double_click" : "click";
      if ("id" in at) {
        const answer = await call(tool, { pid, window_id: id, element_token: at.id });
        const refusal = driverRefusal(answer);
        if (refusal) throw new Error(`The desktop driver refused the click: ${refusal}`);
        return;
      }
      // A pixel click means nothing to the driver without a screenshot of that window to read the pixels on: it
      // refuses the point otherwise. So the window is read first, and the click names the capture it was measured
      // against, which is also what keeps it from being applied to a picture of some other window.
      const capture = await call("get_window_state", {
        pid,
        window_id: id,
        include_accessibility_tree: false,
        include_screenshot: true,
      });
      const captureId = structuredIn(capture)?.capture_id;
      const answer = await call(tool, {
        pid,
        window_id: id,
        x: at.x,
        y: at.y,
        ...(typeof captureId === "string" ? { capture_id: captureId } : {}),
      });
      const refusal = driverRefusal(answer);
      if (refusal) throw new Error(`The desktop driver refused the click: ${refusal}`);
    },
    async type(window: DesktopWindow, into: DesktopElement | null, value: string): Promise<void> {
      await keyboard("type_text", { ...(into ? { element_token: into.id } : {}), text: value }, window);
    },
    async press(window: DesktopWindow, key: string): Promise<void> {
      await keyboard("press_key", { key }, window);
    },
    async scroll(window: DesktopWindow, direction: "up" | "down"): Promise<void> {
      const { pid, windowId: id } = address(window);
      const answer = await call("scroll", { pid, window_id: id, direction });
      const refusal = driverRefusal(answer);
      if (refusal) throw new Error(`The desktop driver refused to scroll: ${refusal}`);
    },
  };
}

/** The PNG the driver returned in an answer, as base64. Null when this answer carried no screenshot. */
export function screenshotIn(answer: DynamicRecord | null): string | null {
  const result = answer && isDynamicRecord(answer.result) ? answer.result : null;
  const content = result?.content;
  if (!Array.isArray(content)) return null;
  for (const item of content) {
    if (!isDynamicRecord(item) || item.type !== "image") continue;
    const data = item.data;
    if (typeof data === "string" && data.length > 0) return data;
  }
  return null;
}

/**
 * Reads the window for a frame and nothing else. A screenshot-only read has no accessibility tree to fail on,
 * so a window whose tree the driver cannot resolve still gives its picture.
 */
export async function captureWindowFrame(call: DriverCall, window: DesktopWindow): Promise<string | null> {
  const found = windowAddress(window.id);
  if (!found) return null;
  const answer = await call("get_window_state", {
    pid: found.pid,
    window_id: found.windowId,
    include_accessibility_tree: false,
    include_screenshot: true,
  });
  return screenshotIn(answer);
}
