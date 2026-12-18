import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  DESKTOP_TEACH_MAX_ROWS,
  DESKTOP_TEACH_MAX_SCREENS,
  type DesktopTeachRow,
  type DesktopTeachScreen,
} from "@openbot/contracts/ipc";
import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { createOpenBotLogger } from "@openbot/logging";

const logger = createOpenBotLogger("desktop-teach");

/** How often the recording looks at the frontmost window. */
const POLL_MS = 1_200;
/** A recording ends after this long, like the browser teach recording. */
const MAX_DURATION_MS = 10 * 60 * 1_000;
/** Each accessibility walk is bounded, so one slow app cannot stall the recording. */
const READ_TIMEOUT_MS = 400;
const WAYLAND_READ_TIMEOUT_MS = 2_000;
const READ_DEPTH = 6;
const ROLE_CHARACTERS = 24;
const NAME_CHARACTERS = 80;
/** The driver's own windows are never part of what the user did. */
const DRIVER_APP_NAME = "cua-driver";

export type DesktopTeachCall = (tool: string, args: DynamicRecord) => Promise<unknown>;

export interface DesktopTeachRecorderOptions {
  call: DesktopTeachCall;
  ownPid: number;
  activeWindowId?: (() => Promise<number | null>) | undefined;
  activeWindow?: (() => Promise<ActiveWindow | null>) | undefined;
  now?: (() => number) | undefined;
  pollMs?: number | undefined;
  maxScreens?: number | undefined;
  maxDurationMs?: number | undefined;
}

interface ActiveWindow {
  pid: number;
  title: string;
}

interface FrontWindow {
  windowId: number;
  pid: number;
  app: string;
  title: string;
  zIndex: number | null;
}

/**
 * Records what the user did on the whole desktop by looking at it: on a timer it reads the
 * frontmost window and its accessibility tree, and keeps a screen each time that tree changes.
 * It observes the result of an action, not the action itself, because nothing in the app can see
 * the user's pointer or keys outside its own windows.
 */
export class DesktopTeachRecorder {
  readonly #call: DesktopTeachCall;
  readonly #ownPid: number;
  readonly #activeWindowId: DesktopTeachRecorderOptions["activeWindowId"];
  readonly #activeWindow: DesktopTeachRecorderOptions["activeWindow"];
  readonly #now: () => number;
  readonly #pollMs: number;
  readonly #maxScreens: number;
  readonly #maxDurationMs: number;
  #timer: NodeJS.Timeout | null = null;
  #screens: DesktopTeachScreen[] = [];
  #fingerprint: string | null = null;
  #startedAt = 0;
  #reading = false;
  #warned = false;

  constructor(options: DesktopTeachRecorderOptions) {
    this.#call = options.call;
    this.#ownPid = options.ownPid;
    this.#activeWindowId = options.activeWindowId;
    this.#activeWindow = options.activeWindow;
    this.#now = options.now ?? Date.now;
    this.#pollMs = options.pollMs ?? POLL_MS;
    this.#maxScreens = options.maxScreens ?? DESKTOP_TEACH_MAX_SCREENS;
    this.#maxDurationMs = options.maxDurationMs ?? MAX_DURATION_MS;
  }

  isRecording(): boolean {
    return this.#timer !== null;
  }

  start(): void {
    if (this.#timer) return;
    this.#screens = [];
    this.#fingerprint = null;
    this.#startedAt = this.#now();
    this.#warned = false;
    this.#timer = setInterval(() => void this.#poll(), this.#pollMs);
    this.#timer.unref();
    void this.#poll();
  }

  stop(save: boolean): DesktopTeachScreen[] {
    this.#halt();
    const screens = this.#screens;
    this.#screens = [];
    return save ? screens : [];
  }

  #halt(): void {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
  }

  async #poll(): Promise<void> {
    const timer = this.#timer;
    if (!timer || this.#reading) return;
    if (this.#now() - this.#startedAt > this.#maxDurationMs) {
      this.#halt();
      return;
    }
    this.#reading = true;
    try {
      const front = await this.#frontWindow();
      if (!front || this.#timer !== timer) return;
      const rows = await this.#rows(front);
      if (rows === null || this.#timer !== timer) return;
      const fingerprint = [String(front.windowId), front.title, ...rows.map(rowKey)].join("\u001e");
      if (fingerprint === this.#fingerprint) return;
      this.#fingerprint = fingerprint;
      this.#screens.push({ at: this.#now(), app: front.app, title: front.title, rows });
      if (this.#screens.length >= this.#maxScreens) this.#halt();
    } catch (error) {
      if (!this.#warned) {
        this.#warned = true;
        logger.warn("The desktop recording could not read the screen.", { error });
      }
    } finally {
      this.#reading = false;
    }
  }

  /** The window the user is working in: the highest stacking order that this app does not own. */
  async #frontWindow(): Promise<FrontWindow | null> {
    const activeId = await this.#activeWindowId?.();
    const active = await this.#activeWindow?.();
    const payload = structured(await this.#call("list_windows", { on_screen_only: true }));
    if (!isDynamicRecord(payload) || !Array.isArray(payload.windows)) return null;
    const candidates: FrontWindow[] = [];
    for (const entry of payload.windows) {
      if (!isDynamicRecord(entry)) continue;
      const { window_id: windowId, pid, z_index: zIndex } = entry;
      if (typeof windowId !== "number" || typeof pid !== "number") continue;
      if (pid === this.#ownPid || entry.is_on_screen === false) continue;
      const app = isString(entry.app_name) ? entry.app_name : "";
      if (app === DRIVER_APP_NAME) continue;
      candidates.push({
        windowId,
        pid,
        app,
        title: isString(entry.title) ? entry.title : "",
        zIndex: typeof zIndex === "number" ? zIndex : null,
      });
    }
    // A session that names the window the user is in has the best answer, and a window it names that
    // the driver does not list is one this recording must not touch. A session that names nothing at
    // all - KDE Wayland with its accessibility bridge off answers null on every poll - falls through
    // to the stacking order below instead of recording no screens at all.
    if (activeId !== undefined && activeId !== null)
      return candidates.find((candidate) => candidate.windowId === activeId) ?? null;
    if (active !== undefined && active !== null) {
      const matches = candidates.filter(
        (candidate) => candidate.pid === active.pid && (!active.title || candidate.title === active.title),
      );
      if (matches.length === 1) return matches[0] ?? null;
    }
    const ordered = candidates.filter(
      (candidate): candidate is FrontWindow & { zIndex: number } => candidate.zIndex !== null,
    );
    if (ordered.length > 0)
      return ordered.reduce((front, candidate) => (candidate.zIndex > front.zIndex ? candidate : front));
    // A driver that cannot order windows reports no z_index. With one window the answer is still
    // certain; with several, the front one is unknown and the recording waits for the next poll.
    return candidates.length === 1 ? (candidates[0] ?? null) : null;
  }

  /**
   * The elements a window shows, as role and label only. A field's value is never read, so the
   * recording cannot carry what the user typed.
   */
  async #rows(front: FrontWindow): Promise<DesktopTeachRow[] | null> {
    const payload = structured(
      await this.#call("get_window_state", {
        window_id: front.windowId,
        pid: front.pid,
        tree_format: "elements",
        include_screenshot: false,
        max_elements: DESKTOP_TEACH_MAX_ROWS,
        max_depth: READ_DEPTH,
        timeout_ms: this.#activeWindow ? WAYLAND_READ_TIMEOUT_MS : READ_TIMEOUT_MS,
      }),
    );
    if (!isDynamicRecord(payload) || !Array.isArray(payload.elements)) return null;
    // A walk that ran out of its budget leaves a partial tree, and recording it would tell the agent
    // that elements had gone. The next poll reads the whole screen again. A window whose app has no
    // accessibility tree reports elements_complete false with its window alone, and that is the
    // whole truth about it, so it is recorded.
    if (payload.truncated === true) return null;
    const rows: DesktopTeachRow[] = [];
    const seen = new Set<string>();
    for (const element of payload.elements) {
      if (!isDynamicRecord(element)) continue;
      const role = clamp(isString(element.role) ? element.role.trim() : "", ROLE_CHARACTERS);
      const name = clamp(isString(element.label) ? element.label.trim() : "", NAME_CHARACTERS);
      if (!speaks(name)) continue;
      const key = rowKey({ role, name });
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ role, name });
      if (rows.length >= DESKTOP_TEACH_MAX_ROWS) break;
    }
    return rows;
  }
}

export async function x11ActiveWindowId(): Promise<number | null> {
  const { stdout } = await promisify(execFile)("xdotool", ["getactivewindow"], { timeout: READ_TIMEOUT_MS }).catch(
    () => ({ stdout: "" }),
  );
  const id = Number(stdout.trim());
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function waylandActiveWindow(helperPath: string): Promise<ActiveWindow | null> {
  try {
    const { stdout } = await promisify(execFile)(helperPath, ["--active-window"], { timeout: READ_TIMEOUT_MS });
    const result = JSON.parse(stdout);
    if (!isDynamicRecord(result) || typeof result.pid !== "number" || !Number.isSafeInteger(result.pid)) return null;
    return result.pid > 0 && isString(result.title) ? { pid: result.pid, title: result.title } : null;
  } catch {
    return null;
  }
}

function structured(result: unknown): DynamicRecord | null {
  if (!isDynamicRecord(result) || result.isError) return null;
  return isDynamicRecord(result.structuredContent) ? result.structuredContent : null;
}

function rowKey(row: DesktopTeachRow): string {
  return `${row.role}\u001f${row.name}`;
}

function clamp(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/**
 * Whether a label says anything: a row of only object-replacement marks is what a Chromium window
 * reports for its own panels, and it tells the agent nothing about the task.
 */
function speaks(name: string): boolean {
  return /[\p{L}\p{N}]/u.test(name);
}
