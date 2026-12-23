import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { DesktopElement, DesktopReplayPort, DesktopWindow } from "./teach-desktop-executor";

/** What one cua-driver tool call returns, reduced to what replay needs. The wiring maps the MCP result onto it. */
export interface CuaCallResult {
  /** The text content parts, joined. */
  text: string;
  isError?: boolean;
  structured?:
    | {
        status?: string;
        refusal?: { code?: string; message?: string };
        hint?: string;
        code?: string;
        windows?: unknown;
        elements?: unknown;
        truncated?: boolean;
      }
    | undefined;
}

type CuaToolArgs = {
  app?: string;
  pid?: number;
  window_id?: number;
  include_accessibility_tree?: boolean;
  include_screenshot?: boolean;
  tree_format?: "elements";
  element_token?: string;
  count?: number;
  x?: number;
  y?: number;
  text?: string;
  delivery_mode?: "foreground";
  coordinate_frame?: "desktop";
  button?: "right";
  key?: string;
  direction?: "up" | "down";
};

export type CuaCall = (tool: string, args: CuaToolArgs) => Promise<CuaCallResult>;

const WINDOW_LINE = /window_id=(\d+)\s+pid=(\d+)\s+"(.*)"\s+\d+x\d+[+-]\d+[+-]\d+(?:\s+app=(\S+))?\s*$/u;
const SNAPSHOT = /snapshot_id=(s[0-9a-f]{8})/u;
const ROW = /^\s*-\s*\[(\d+)\]\s+(.+?)\s+"(.*)"(?:\s*=\s*".*")?\s+\[actions=/u;

/** A window id carries the pid too, because every driver tool needs both. "120644:50331660". */
const windowId = (pid: string, id: string) => `${pid}:${id}`;
function ids(window: DesktopWindow): { pid: number; window_id: number } {
  const [pid, id] = window.id.split(":");
  return { pid: Number(pid), window_id: Number(id) };
}

export function parseWindows(text: string): DesktopWindow[] {
  const found: DesktopWindow[] = [];
  for (const line of text.split("\n")) {
    const [, id, pid, title, app = ""] = WINDOW_LINE.exec(line.trim()) ?? [];
    if (id !== undefined && pid !== undefined && title !== undefined) found.push({ id: windowId(pid, id), title, app });
  }
  return found;
}

function readWindows(result: CuaCallResult): DesktopWindow[] {
  const windows = result.structured?.windows;
  if (!Array.isArray(windows)) return parseWindows(result.text);
  return windows.flatMap((window): DesktopWindow[] => {
    if (!isDynamicRecord(window)) return [];
    const { pid, window_id: id, title, app_name: app } = window;
    if (typeof pid !== "number" || typeof id !== "number" || typeof title !== "string") return [];
    return [{ id: windowId(String(pid), String(id)), title, app: typeof app === "string" ? app : "" }];
  });
}

/** Rows look like `- [5] button "Cancel" [actions=[click]]`. Label-only lines carry no row number and are skipped. */
export function parseElements(text: string): DesktopElement[] {
  const snapshot = SNAPSHOT.exec(text)?.[1];
  if (!snapshot) return [];
  const rows: DesktopElement[] = [];
  for (const line of text.split("\n")) {
    const [, index, role, name] = ROW.exec(line) ?? [];
    if (index !== undefined && role !== undefined && name !== undefined)
      rows.push({ id: `${snapshot}:${index}`, role, name });
  }
  return rows;
}

function readElements(result: CuaCallResult): DesktopElement[] {
  if (result.structured?.truncated === true) return [];
  const elements = result.structured?.elements;
  if (!Array.isArray(elements)) return parseElements(result.text);
  return elements.flatMap((element): DesktopElement[] => {
    if (!isDynamicRecord(element)) return [];
    const { element_token: id, role, label: name } = element;
    if (typeof id !== "string" || typeof role !== "string" || typeof name !== "string") return [];
    return [{ id, role, name }];
  });
}

function failure(tool: string, result: CuaCallResult): Error {
  const refusal = result.structured?.refusal?.code ?? result.structured?.code;
  const hint = result.structured?.hint;
  return new Error(
    `${tool} failed${refusal ? ` (${refusal})` : ""}: ${result.text.split("\n")[0]?.slice(0, 200)}${hint ? ` Next: ${hint}` : ""}`,
  );
}

const same = (left: string, right: string) =>
  left.trim().replace(/\s+/gu, " ").toLowerCase() === right.trim().replace(/\s+/gu, " ").toLowerCase();

/**
 * The DesktopReplayPort over the cua-driver tools. Rules learned from the real driver:
 * every call needs the pid, a pixel click needs a prior read of that window, text and keys go in the foreground
 * (background typing has no backend on X11), and an "unverifiable" effect is sent-but-unconfirmed, not a failure.
 */
export function cuaDesktopPort(call: CuaCall): DesktopReplayPort {
  const run: CuaCall = async (tool, args) => {
    const result = await call(tool, args);
    if (result.isError || result.structured?.status === "refused") throw failure(tool, result);
    return result;
  };
  return {
    async findWindow(app, title) {
      const filtered = app ? readWindows(await run("list_windows", { app })) : [];
      const all = filtered.length > 0 ? filtered : readWindows(await run("list_windows", {}));
      const pool = app ? all.filter((window) => same(window.app, app)) : all;
      if (title) {
        const exact = pool.filter((window) => same(window.title, title));
        return exact.length === 1 ? (exact[0] ?? null) : null;
      }
      // No title taught: only one candidate is safe. Two look-alikes mean no match.
      return pool.length === 1 ? (pool[0] ?? null) : null;
    },
    async elements(window) {
      return readElements(
        await run("get_window_state", { ...ids(window), tree_format: "elements", include_screenshot: false }),
      );
    },
    async click(window, at, clickCount, button) {
      const args = { ...ids(window), count: clickCount, ...(button === "right" ? { button } : {}) };
      if ("id" in at) {
        await run("click", { ...args, element_token: at.id });
        return;
      }
      await run("get_window_state", { ...ids(window), include_accessibility_tree: false });
      await run("click", { ...args, x: at.x, y: at.y, coordinate_frame: "desktop", delivery_mode: "foreground" });
    },
    async type(window, into, text) {
      await run("type_text", {
        ...ids(window),
        text,
        delivery_mode: "foreground",
        ...(into ? { element_token: into.id } : {}),
      });
    },
    async press(window, key) {
      await run("press_key", { ...ids(window), key: key.toLowerCase(), delivery_mode: "foreground" });
    },
    async scroll(window, direction) {
      await run("scroll", { ...ids(window), direction });
    },
  };
}
