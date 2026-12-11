import type { TeachStepInput } from "@openbot/contracts/ipc";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";

type TapContext = { app?: string; window?: string; role?: string; label?: string };

/** One line of the helper's output, checked. Anything else is dropped. */
export type InputTapEvent =
  | { t: "ready" }
  | { t: "error"; reason: string }
  | {
      t: "click";
      button: "left" | "right";
      double: boolean;
      x?: number;
      y?: number;
      role?: string;
      label?: string;
      app?: string;
      window?: string;
    }
  | { t: "key"; key: "Enter" | "Tab" | "Escape" }
  | { t: "text"; secure: boolean; context?: TapContext }
  | { t: "scroll"; dy: number; app?: string; window?: string };

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

export function parseInputTapLine(line: string): InputTapEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isDynamicRecord(value)) return null;
  const record = value;
  switch (record.t) {
    case "ready":
      return { t: "ready" };
    case "error":
      return { t: "error", reason: text(record.reason) ?? "unknown" };
    case "click": {
      const event: InputTapEvent = {
        t: "click",
        button: record.button === "right" ? "right" : "left",
        double: record.double === true,
      };
      if (typeof record.x === "number") event.x = record.x;
      if (typeof record.y === "number") event.y = record.y;
      for (const key of ["role", "label", "app", "window"] as const) {
        const field = text(record[key]);
        if (field !== undefined) event[key] = field;
      }
      return event;
    }
    case "key":
      return record.key === "Enter" || record.key === "Tab" || record.key === "Escape"
        ? { t: "key", key: record.key }
        : null;
    case "text": {
      const context: TapContext = {};
      for (const key of ["role", "label", "app", "window"] as const) {
        const field = text(record[key]);
        if (field !== undefined) context[key] = field;
      }
      return { t: "text", secure: record.secure === true, ...(Object.keys(context).length > 0 ? { context } : {}) };
    }
    case "scroll":
      return typeof record.dy === "number"
        ? {
            t: "scroll",
            dy: record.dy,
            ...(typeof record.app === "string" ? { app: record.app } : {}),
            ...(typeof record.window === "string" ? { window: record.window } : {}),
          }
        : null;
    default:
      return null;
  }
}

const SCROLL_QUIET_MS = 600;

/**
 * Turns the helper's events into steps. Many key presses after one click become one "type" step into that field.
 * A burst of scrolling becomes one scroll step. Typing in a password field is flagged so the store masks it.
 */
export class InputTapSteps {
  #lastClick: Extract<InputTapEvent, { t: "click" }> | null = null;
  #typed: string | null = null;
  #scroll: (Extract<InputTapEvent, { t: "scroll" }> & { at: number }) | null = null;

  /** Steps ready to store for one event. Scroll steps are held until a different event or `flush`. */
  push(event: InputTapEvent, now: number): TeachStepInput[] {
    const steps: TeachStepInput[] = [];
    if (event.t !== "scroll") steps.push(...this.flush());
    switch (event.t) {
      case "click": {
        this.#lastClick = event;
        this.#typed = null;
        const target: NonNullable<TeachStepInput["target"]> = {};
        if (event.role) target.role = event.role;
        if (event.label) target.label = event.label;
        if (event.x !== undefined) target.x = event.x;
        if (event.y !== undefined) target.y = event.y;
        steps.push({
          action: event.double ? "double_click" : "click",
          ...(event.app ? { app: event.app } : {}),
          ...(event.window ? { window: event.window } : {}),
          target,
          ...(event.button === "right" ? { note: "right click" } : {}),
        });
        break;
      }
      case "text": {
        const field = event.context ?? this.#lastClick;
        const fingerprint = JSON.stringify([field?.app, field?.window, field?.role, field?.label]);
        if (this.#typed === fingerprint) break;
        this.#typed = fingerprint;
        steps.push({
          action: "type",
          ...(field?.app ? { app: field.app } : {}),
          ...(field?.window ? { window: field.window } : {}),
          target: { ...(field?.role ? { role: field.role } : {}), ...(field?.label ? { label: field.label } : {}) },
          // The helper never sends what was typed. The store replaces a secure field's value with a placeholder.
          ...(event.secure
            ? { value: "", target: { role: "AXSecureTextField", ...(field?.label ? { label: field.label } : {}) } }
            : {}),
        });
        break;
      }
      case "key":
        steps.push({
          action: "key",
          value: event.key,
          ...(this.#lastClick?.app ? { app: this.#lastClick.app } : {}),
          ...(this.#lastClick?.window ? { window: this.#lastClick.window } : {}),
        });
        this.#typed = null;
        break;
      case "scroll":
        if (
          this.#scroll &&
          now - this.#scroll.at <= SCROLL_QUIET_MS &&
          this.#scroll.app === event.app &&
          this.#scroll.window === event.window
        ) {
          this.#scroll = { ...event, dy: this.#scroll.dy + event.dy, at: now };
        } else {
          steps.push(...this.flush());
          this.#scroll = { ...event, at: now };
        }
        break;
      default:
        break;
    }
    return steps;
  }

  /** Steps still held back. Call when the recording stops. */
  flush(): TeachStepInput[] {
    const held = this.#scroll;
    this.#scroll = null;
    if (!held || held.dy === 0) return [];
    return [
      {
        action: "scroll",
        value: held.dy < 0 ? "down" : "up",
        ...(held.app ? { app: held.app } : {}),
        ...(held.window ? { window: held.window } : {}),
      },
    ];
  }
}
