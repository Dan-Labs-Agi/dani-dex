import { type DynamicRecord, isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { Point } from "electron";
import { snapshotIdOf } from "./cua-driver-own-windows";

const MAX_READ_WINDOWS = 32;
const DEFAULT_MAX_ELEMENTS = 250;

export interface WindowRead {
  windowId: number;
  pid: number | null;
  snapshotId: string | null;
  screenshotWidth: number | null;
  hasElements: boolean;
}

export interface ElementAim {
  windowId: number | null;
  snapshotId: string | null;
  row: number | null;
  role: string | null;
  name: string | null;
}

export interface ElementPlace {
  windowId: number;
  screenshotWidth: number;
  x: number;
  y: number;
  screen: Point;
}

interface KeptWindow {
  snapshotId: string | null;
  screenshotWidth: number | null;
  elements: readonly ReadElement[];
}

interface ReadElement {
  row: number;
  role: string;
  name: string;
  place: ElementPlace;
}

export class WindowReads {
  readonly #windows = new Map<number, KeptWindow>();

  keep(read: WindowRead): void {
    const kept = this.#windows.get(read.windowId);
    this.#windows.delete(read.windowId);
    this.#windows.set(read.windowId, {
      snapshotId: read.snapshotId ?? kept?.snapshotId ?? null,
      screenshotWidth: read.screenshotWidth ?? kept?.screenshotWidth ?? null,
      elements: read.snapshotId === null ? (kept?.elements ?? []) : [],
    });
    const oldest = this.#windows.keys().next();
    if (this.#windows.size > MAX_READ_WINDOWS && !oldest.done) this.#windows.delete(oldest.value);
  }

  keepElements(windowId: number, snapshotId: string, answer: unknown): void {
    const kept = this.#windows.get(windowId);
    if (kept?.snapshotId === snapshotId) kept.elements = readElements(windowId, answer);
  }

  screenshotWidth(windowId: number): number | null {
    return this.#windows.get(windowId)?.screenshotWidth ?? null;
  }

  place(aim: ElementAim): ElementPlace | null {
    if (aim.row !== null) {
      for (const { snapshotId, elements } of this.#windows.values())
        if (snapshotId === aim.snapshotId) return elements.find((element) => element.row === aim.row)?.place ?? null;
      return null;
    }
    if (aim.windowId === null) return null;
    const matches = (this.#windows.get(aim.windowId)?.elements ?? []).filter(
      ({ role, name }) =>
        (aim.role === null || plain(role) === plain(aim.role)) &&
        (aim.name === null || plain(name) === plain(aim.name)),
    );
    return matches.length === 1 ? (matches[0]?.place ?? null) : null;
  }
}

export function windowReadOf(answer: DynamicRecord): WindowRead | null {
  const result = answer.ok === true && isDynamicRecord(answer.result) ? answer.result : null;
  const structured = result && isDynamicRecord(result.structuredContent) ? result.structuredContent : null;
  const observation = structured && isDynamicRecord(structured.observation) ? structured.observation : null;
  const state = observation && isDynamicRecord(observation.state) ? observation.state : structured;
  const windowId = numberIn(state?.window_id);
  if (!state || windowId === null) return null;
  const width = numberIn(state.screenshot_width);
  return {
    windowId,
    pid: numberIn(state.pid),
    snapshotId: typeof state.snapshot_id === "string" ? state.snapshot_id : null,
    screenshotWidth: width !== null && width > 0 ? width : null,
    hasElements: numberIn(state.element_count) !== 0,
  };
}

export class DesktopReads {
  readonly #sessions = new Map<string, number | null>();
  readonly #captures = new Map<string, number>();

  forget(session: string): void {
    this.#sessions.set(session, null);
  }

  keep(session: string, answer: DynamicRecord): void {
    const result = answer.ok === true && isDynamicRecord(answer.result) ? answer.result : null;
    const state = result && isDynamicRecord(result.structuredContent) ? result.structuredContent : null;
    const screen = numberIn(state?.screen_width);
    const picture = numberIn(state?.screenshot_width);
    if (!state || !screen || !picture) return;
    this.#sessions.set(session, screen / picture);
    if (typeof state.capture_id === "string") this.#captures.set(state.capture_id, screen / picture);
  }

  screenPerPixel(session: string, args: DynamicRecord): number | null {
    if (typeof args.capture_id === "string") return this.#captures.get(args.capture_id) ?? null;
    const last = this.#sessions.get(session);
    return last === undefined ? 1 : last;
  }
}

export function elementAimOf(args: DynamicRecord): ElementAim | null {
  const target: DynamicRecord = isDynamicRecord(args.target) ? args.target : {};
  const row =
    typeof args.element_token === "string" ? Number(args.element_token.split(":")[1]) : numberIn(args.element_index);
  const role = typeof args.role === "string" ? args.role : null;
  const name = typeof args.name === "string" ? args.name : null;
  if (row === null && role === null && name === null) return null;
  return {
    windowId: numberIn(args.window_id) ?? numberIn(target.window_id),
    snapshotId: snapshotIdOf(args),
    row,
    role,
    name,
  };
}

export function elementReadArguments(read: WindowRead, asked: DynamicRecord): DynamicRecord {
  const observed = isDynamicRecord(asked.observe) ? asked.observe : asked;
  const depth = numberIn(observed.max_depth);
  return {
    pid: read.pid,
    window_id: read.windowId,
    tree_format: "elements",
    include_screenshot: false,
    max_elements: (numberIn(observed.max_elements) ?? DEFAULT_MAX_ELEMENTS) + 1,
    ...(depth === null ? {} : { max_depth: depth }),
  };
}

function plain(text: string): string {
  return text.toLowerCase().replace(/^ax|[\s_]/gu, "");
}

export function numberIn(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readElements(windowId: number, answer: unknown): ReadElement[] {
  const state = isDynamicRecord(answer) && isDynamicRecord(answer.structuredContent) ? answer.structuredContent : {};
  if (!Array.isArray(state.elements)) return [];
  const root = state.elements.filter(isDynamicRecord).find(({ depth }) => depth === 0);
  const rootFrame = isDynamicRecord(root?.frame) ? root.frame : {};
  const bounds = isDynamicRecord(state.window_bounds) ? state.window_bounds : rootFrame;
  const left = numberIn(bounds.x);
  const top = numberIn(bounds.y);
  const width = numberIn(bounds.width) ?? numberIn(bounds.w);
  if (left === null || top === null || width === null || width <= 0) return [];
  return state.elements.flatMap((element: unknown) => {
    if (!isDynamicRecord(element) || !isDynamicRecord(element.frame)) return [];
    const row = numberIn(element.element_index);
    const { x, y, w, h } = element.frame;
    if (row === null || typeof x !== "number" || typeof y !== "number") return [];
    if (typeof w !== "number" || typeof h !== "number") return [];
    const screen = { x: x + w / 2, y: y + h / 2 };
    return [
      {
        row,
        role: typeof element.role === "string" ? element.role : "",
        name: typeof element.label === "string" ? element.label : "",
        place: { windowId, screenshotWidth: width, x: screen.x - left, y: screen.y - top, screen },
      },
    ];
  });
}
