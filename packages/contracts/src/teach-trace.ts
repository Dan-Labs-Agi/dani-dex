/** One element of a window as the driver read it, kept raw so a trainer can build its own candidate list. */
export interface TeachElement {
  /** The driver's own address for the element in the read that produced this snapshot. */
  id: string;
  role: string;
  /** The visible or accessible name. Empty when the element has none. */
  label: string;
  /** Element bounds in screen pixels: left, top, right, bottom. */
  frame?: [number, number, number, number];
  /** The same bounds in the delivered screenshot's pixels, which is what a pointer click is measured in. */
  screenshotFrame?: [number, number, number, number];
  /** Screenshot pixels per screen pixel. Below 1 when the picture was downsized before delivery. */
  frameScale?: number;
  enabled?: boolean;
  visible?: boolean;
}

/** The window as it stood at one moment: what the agent saw, and the picture it saw it in. */
export interface TeachSnapshot {
  /** Milliseconds since the recording started, or since the epoch for an agent run. */
  at: number;
  app?: string;
  window?: string;
  url?: string;
  /** The delivered screenshot's size in pixels. */
  width?: number;
  height?: number;
  elements: TeachElement[];
  /** The visible text, in reading order, built from the elements' own names. */
  screenText: string[];
  /** Path of the picture taken with this snapshot. */
  screenshot?: string;
}

/** How a step's effect was established. `none` means nothing was observed and the step is not verified. */
export type TeachVerificationMethod = "accessibility_diff" | "value_read" | "screenshot_diff" | "assertion" | "none";

/** What a step was seen to do, and what proved it. A boolean alone is not enough to train on or to trust. */
export interface TeachVerification {
  verified: boolean;
  method: TeachVerificationMethod;
  /** One sentence naming what changed, or why nothing could be observed. */
  observed?: string;
  /** The index of the step whose snapshot is the evidence, when it is another step's. */
  evidenceStep?: number;
  /** When the observation was made. */
  at: number;
}

export type TeachStepOutcome = "success" | "failed" | "retried";

/** One thing the user did while teaching a workflow, in terms any app can answer to. */
export type TeachAction = "click" | "double_click" | "type" | "key" | "scroll" | "select" | "navigate" | "wait" | "note";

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
  /** What the window looked like after the step, with the element list and visible text the agent saw. */
  snapshot?: TeachSnapshot;
  /** What the step was seen to do. Absent on a step nothing was read after. */
  verification?: TeachVerification;
  /** Whether the step was seen to work. `retried` marks a step a later step repeats. */
  outcome?: TeachStepOutcome;
  /** The step this one retries. */
  retryOf?: number;
  /** Who produced the step: `human`, or the model version string for an agent run. */
  producedBy?: string;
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
  /** The instruction this demonstration carries out, verbatim, as the training row needs it. */
  instruction?: string;
  /** Who produced the steps: `human` for a recording, a model version string for an agent run. */
  producedBy?: string;
  /** How the session ended. */
  sessionOutcome?: "completed" | "abandoned";
  steps: TeachStep[];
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
