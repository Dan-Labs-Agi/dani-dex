import type { BrowserTarget, TeachStep, TeachTarget } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { ReplayExecutor } from "./teach-replay";

/** What the browser replay needs from the embedded browser. The wiring supplies it from the browser engine. */
export interface BrowserReplayPort {
  /** True when exactly this target is on the page now. */
  exists(target: BrowserTarget): Promise<boolean>;
  click(target: BrowserTarget, clickCount: number): Promise<void>;
  type(target: BrowserTarget | undefined, text: string): Promise<void>;
  press(key: string): Promise<void>;
  select(target: BrowserTarget, option: string): Promise<void>;
  scroll(direction: "up" | "down"): Promise<void>;
  navigate(url: string): Promise<void>;
}

/**
 * The taught target as a browser target. Role and name come first because they survive a redesign;
 * text next; a selector or a pixel position only when nothing names the element.
 */
export function browserTargetOf(target: TeachTarget | undefined): BrowserTarget | null {
  if (!target) return null;
  if (target.role && target.label) return { kind: "role", role: target.role, name: target.label, exact: true };
  if (target.text) return { kind: "text", text: target.text, exact: true };
  if (target.label) return { kind: "text", text: target.label, exact: true };
  if (target.selector) return { kind: "css", selector: target.selector };
  if (target.x !== undefined && target.y !== undefined) return { kind: "point", x: target.x, y: target.y };
  return null;
}

function isBrowserTarget(value: unknown): value is BrowserTarget {
  if (!isDynamicRecord(value)) return false;
  const { kind, ref, revision, role, name, exact, nth, text, selector, x, y } = value;
  const validNth = nth === undefined || typeof nth === "number";
  const validExact = exact === undefined || typeof exact === "boolean";
  switch (kind) {
    case "ref":
      return typeof ref === "string" && typeof revision === "number";
    case "role":
      return typeof role === "string" && (name === undefined || typeof name === "string") && validExact && validNth;
    case "text":
      return typeof text === "string" && validExact && validNth;
    case "css":
      return typeof selector === "string" && validNth;
    case "point":
      return typeof x === "number" && typeof y === "number";
    default:
      return false;
  }
}

/** A replay executor over the embedded browser. It never retargets: a target that is not found stays missing. */
export function browserReplayExecutor(port: BrowserReplayPort): ReplayExecutor {
  return {
    async locate(step: TeachStep) {
      const target = browserTargetOf(step.target);
      if (target === null) return null;
      return (await port.exists(target)) ? target : null;
    },
    async perform(step: TeachStep, handle: unknown, value: string | undefined) {
      if (handle != null && !isBrowserTarget(handle)) throw new Error("Invalid browser replay target.");
      const target = handle ?? null;
      switch (step.action) {
        case "click":
        case "double_click":
          if (!target) throw new Error("There is nothing to click.");
          return port.click(target, step.action === "double_click" ? 2 : 1);
        case "type":
          if (value === undefined) throw new Error("There is no value to type.");
          return port.type(target ?? undefined, value);
        case "key":
          if (!step.value) throw new Error("There is no key to press.");
          return port.press(step.value);
        case "select":
          if (!target || value === undefined) throw new Error("There is nothing to choose.");
          return port.select(target, value);
        case "scroll":
          return port.scroll(step.value === "up" ? "up" : "down");
        case "navigate":
          if (!step.value) throw new Error("There is no address to open.");
          return port.navigate(step.value);
        default:
          return;
      }
    },
  };
}
