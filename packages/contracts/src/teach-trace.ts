import type { DesktopTeachScreen } from "./ipc-desktop-teach";

/** One thing the user did while teaching a workflow, in terms any app can answer to. */
export type TeachAction =
  | "click"
  | "double_click"
  | "type"
  | "key"
  | "scroll"
  | "select"
  | "navigate"
  | "wait"
  | "note";

export interface TeachTarget {
  /** Accessibility role or HTML role: button, textbox, menuitem. */
  role?: string;
  /** The visible or accessible name of the element. */
  label?: string;
  /** Text inside the element. */
  text?: string;
  /** A CSS selector, for the embedded browser only. */
  selector?: string;
  /** Pixel position inside the window, the last resort when nothing names the element. */
  x?: number;
  y?: number;
}

export interface TeachStep {
  index: number;
  /** Milliseconds since the recording started. */
  at: number;
  action: TeachAction;
  app?: string;
  window?: string;
  target?: TeachTarget;
  /** Typed text, a key name or a chosen option. Replaced with {{secret}} when it may be one. */
  value?: string;
  /** True when the value was hidden. Replay asks the user for it instead of guessing. */
  masked?: boolean;
  /** What the user said about this step, such as "wait for the grid to load". */
  note?: string;
  /** Path of a screenshot taken just after the step. */
  screenshot?: string;
}

export type TeachStepInput = Omit<TeachStep, "index" | "at" | "masked">;

export interface TeachTrace {
  id: string;
  name: string;
  /** The software being taught, when the user said. */
  app?: string;
  status: "recording" | "ready";
  startedAt: number;
  stoppedAt?: number;
  steps: TeachStep[];
  screens?: DesktopTeachScreen[];
}

export interface TeachTraceSummary {
  id: string;
  name: string;
  app?: string;
  status: "recording" | "ready";
  startedAt: number;
  stepCount: number;
}

export interface TeachStartInput {
  name: string;
  app?: string;
}

export interface TeachAppendInput {
  id: string;
  step: TeachStepInput;
}

export interface TeachIdInput {
  id: string;
}

export interface TeachCaptureStartInput {
  /** The recording that receives the steps. */
  id: string;
}

/** State of the desktop input capture that feeds a recording. */
export interface TeachCaptureStatus {
  state: "idle" | "starting" | "capturing" | "unsupported" | "accessibility_denied" | "error";
  traceId?: string;
  /** Steps stored since capture started. */
  steps: number;
  reason?: string;
}

export interface TeachSkillDraft {
  slug: string;
  markdown: string;
}
