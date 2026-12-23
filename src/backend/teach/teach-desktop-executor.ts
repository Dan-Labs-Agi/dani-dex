import type { TeachStep, TeachTarget } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { ReplayExecutor } from "./teach-replay";

/** One element of a window's accessibility tree, as the desktop driver reads it. */
export interface DesktopElement {
  /** The driver's own address for the element in the current read. */
  id: string;
  role: string;
  name: string;
}

export interface DesktopWindow {
  id: string;
  app: string;
  title: string;
}

/** What desktop replay needs from the computer use driver. The wiring supplies it from the driver's tools. */
export interface DesktopReplayPort {
  /** The window the step was taught in, or null when no open window matches. */
  findWindow(app: string | undefined, title: string | undefined): Promise<DesktopWindow | null>;
  /** The accessibility tree of the window now. */
  elements(window: DesktopWindow): Promise<readonly DesktopElement[]>;
  click(
    window: DesktopWindow,
    at: DesktopElement | { x: number; y: number },
    clickCount: number,
    button?: "right",
  ): Promise<void>;
  type(window: DesktopWindow, into: DesktopElement | null, text: string): Promise<void>;
  press(window: DesktopWindow, key: string): Promise<void>;
  scroll(window: DesktopWindow, direction: "up" | "down"): Promise<void>;
}

type DesktopHandle = {
  window: DesktopWindow;
  element: DesktopElement | null;
  point: { x: number; y: number } | null;
};

function isDesktopHandle(value: unknown): value is DesktopHandle {
  if (!isDynamicRecord(value)) return false;
  const { window, element, point } = value;
  return (
    isDynamicRecord(window) &&
    typeof window.id === "string" &&
    typeof window.app === "string" &&
    typeof window.title === "string" &&
    (element === null ||
      (isDynamicRecord(element) &&
        typeof element.id === "string" &&
        typeof element.role === "string" &&
        typeof element.name === "string")) &&
    (point === null || (isDynamicRecord(point) && typeof point.x === "number" && typeof point.y === "number"))
  );
}

/** "AXButton", "push button" and "PushButton" are the same role on three desktops. */
export function normalRole(role: string): string {
  return role
    .replace(/^AX/u, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, "")
    .replace(/^pushbutton$/u, "button")
    .replace(/^textfield$|^entry$|^edit$|^text$/u, "textbox")
    .replace(/^securetextfield$|^passwordtext$/u, "textbox");
}

const normalName = (name: string) => name.trim().replace(/\s+/gu, " ").toLowerCase();

/**
 * The one element the taught role and name point at. Zero or several matches give null: replay never picks
 * between two look-alikes, and never takes a different element because the right one is gone.
 */
export function matchElement(elements: readonly DesktopElement[], target: TeachTarget): DesktopElement | null {
  const name = target.label ?? target.text;
  if (!name) return null;
  const wantedName = normalName(name);
  const wantedRole = target.role ? normalRole(target.role) : null;
  const found = elements.filter(
    (element) =>
      normalName(element.name) === wantedName && (wantedRole === null || normalRole(element.role) === wantedRole),
  );
  return found.length === 1 ? (found[0] ?? null) : null;
}

/** A replay executor over any desktop app. Same stop reasons as the browser one: a missing target stays missing. */
export function desktopReplayExecutor(port: DesktopReplayPort): ReplayExecutor<DesktopHandle> {
  // Keys and scrolls have no target to locate, so they go to the window of the step before, or the one they name.
  let lastWindow: DesktopWindow | null = null;
  return {
    async locate(step: TeachStep): Promise<DesktopHandle | null> {
      const window = await port.findWindow(step.app, step.window);
      if (!window) return null;
      lastWindow = window;
      const target = step.target;
      if (target?.label || target?.text) {
        const element = matchElement(await port.elements(window), target);
        return element ? { window, element, point: null } : null;
      }
      if (target?.x !== undefined && target.y !== undefined)
        return { window, element: null, point: { x: target.x, y: target.y } };
      return step.action === "key" || step.action === "scroll" || step.action === "type"
        ? { window, element: null, point: null }
        : null;
    },
    async perform(step: TeachStep, handle: unknown, value: string | undefined) {
      if (handle != null && !isDesktopHandle(handle)) throw new Error("Invalid desktop replay target.");
      const given = handle ?? null;
      const window =
        given?.window ??
        (step.app || step.window
          ? await port.findWindow(step.app, step.window)
          : (lastWindow ?? (await port.findWindow(undefined, undefined))));
      if (!window) throw new Error("There is no window to act in.");
      lastWindow = window;
      const found: DesktopHandle = handle ?? { window, element: null, point: null };
      const at = found.element ?? found.point;
      switch (step.action) {
        case "click":
        case "double_click":
          if (!at) throw new Error("There is nothing to click.");
          return step.note === "right click"
            ? port.click(found.window, at, step.action === "double_click" ? 2 : 1, "right")
            : port.click(found.window, at, step.action === "double_click" ? 2 : 1);
        case "type":
          if (value === undefined) throw new Error("There is no value to type.");
          return port.type(found.window, found.element, value);
        case "key":
          if (!step.value) throw new Error("There is no key to press.");
          return port.press(found.window, step.value);
        case "scroll":
          return port.scroll(found.window, step.value === "up" ? "up" : "down");
        default:
          throw new Error("This desktop action is not supported.");
      }
    },
  };
}
