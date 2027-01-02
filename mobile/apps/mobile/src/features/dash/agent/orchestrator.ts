import { type Action, InvalidAction, isTerminal } from "./actions";
import type { Verdict } from "./safety-policy";

/** One step from a model: the action and the model's own one-line note. */
export interface Prediction {
  action: Action;
  summary: string;
}

export type Outcome =
  | { kind: "done"; answer: string | null }
  | { kind: "infeasible" }
  | { kind: "stopped"; reason: string }
  /** The owner must finish this themselves (payments). */
  | { kind: "handedOff"; reason: string };

/** Lock state as the loop sees it: ready, ready again after a pause, or paused too long. */
export type Gate = "ready" | "resumed" | "expired";

export interface Device {
  predict(task: string, history: readonly string[]): Promise<Prediction>;
  /** Changes when something on screen changes. */
  fingerprint(): Promise<string>;
  execute(action: Action): Promise<boolean>;
  settle(): Promise<void>;
  report(note: string): void;
  guard(prediction: Prediction): Promise<Verdict>;
  confirm(reason: string): Promise<boolean>;
  awaitUsable(): Promise<Gate>;
  clock(): number;
}

export const MAX_ACTIONS = 40;
/** Active time only: a pause on the lock screen does not count. */
export const MAX_MS = 10 * 60_000;
export const PREDICT_TIMEOUT_MS = 120_000;
export const NO_PROGRESS_LIMIT = 3;
const LOCKED_TOO_LONG = "Paused too long while the phone was locked";

const stopped = (reason: string): Outcome => ({ kind: "stopped", reason });
const TIMED_OUT = Symbol("timedOut");

function describe(action: Action): string {
  if (action.type === "inputText") return `Type "${action.text.slice(0, 40)}"`;
  if (action.type === "scroll") return `Scroll ${action.direction}`;
  const names = { click: "Tap", doubleTap: "Double-tap", longPress: "Long-press", drag: "Drag", back: "Go back" };
  const more = { home: "Go home", enter: "Press Enter", wait: "Wait", answer: "Finish", status: "Finish" };
  return { ...names, ...more }[action.type];
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * screen → model → safety check → act → settle → repeat. The model plans and tracks its own progress
 * through the history of its summaries. `cancelled` ends the loop between steps.
 */
export async function runTask(task: string, device: Device, cancelled: () => boolean = () => false): Promise<Outcome> {
  const started = device.clock();
  let paused = 0;
  const history: string[] = [];
  let unchanged = 0;
  let repeated = 0;
  let blocked = 0;
  let failures = 0;
  let last: string | null = null;

  /** Waits out a lock; the time paused is not counted. */
  const usable = async () => {
    const before = device.clock();
    const gate = await device.awaitUsable();
    if (gate === "resumed") paused += device.clock() - before;
    return gate;
  };

  for (let step = 1; step <= MAX_ACTIONS; step++) {
    if (cancelled()) return stopped("Stopped");
    if (device.clock() - started - paused > MAX_MS) return stopped("Time limit reached");
    if ((await usable()) === "expired") return stopped(LOCKED_TOO_LONG);
    device.report(`Thinking… (step ${step})`);
    let prediction: Prediction;
    try {
      const answer = await withTimeout(device.predict(task, history), PREDICT_TIMEOUT_MS);
      if (answer === TIMED_OUT) return stopped("The model took too long to answer");
      prediction = answer;
    } catch (error) {
      if (!(error instanceof InvalidAction)) throw error;
      if (++failures >= NO_PROGRESS_LIMIT) return stopped("The model gave unreadable answers");
      continue;
    }
    failures = 0;
    const { action } = prediction;
    if (action.type === "answer") return { kind: "done", answer: action.text };
    if (action.type === "status") return action.complete ? { kind: "done", answer: null } : { kind: "infeasible" };
    if (isTerminal(action)) return { kind: "done", answer: null };

    const key = JSON.stringify(action);
    repeated = key === last ? repeated + 1 : 0;
    last = key;
    if (repeated >= NO_PROGRESS_LIMIT - 1) return stopped("Stuck repeating the same action");

    // The phone may have locked while the model was thinking: never act on a screen from before that.
    const gate = await usable();
    if (cancelled()) return stopped("Stopped");
    if (gate === "expired") return stopped(LOCKED_TOO_LONG);
    if (gate === "resumed") {
      last = null;
      repeated = 0;
      continue;
    }
    const note = prediction.summary || describe(action);
    const verdict = await device.guard(prediction);
    if (verdict.kind === "deny") {
      if (verdict.handOff) return { kind: "handedOff", reason: verdict.reason };
      history.push(`${note} (blocked: ${verdict.reason})`);
      if (++blocked >= NO_PROGRESS_LIMIT) return stopped(`Stopped: ${verdict.reason}`);
      continue;
    }
    if (verdict.kind === "confirm") {
      device.report(verdict.reason);
      if (!(await device.confirm(verdict.reason))) return stopped(`You said no: ${verdict.reason}`);
      if (cancelled()) return stopped("Stopped");
    }
    blocked = 0;
    device.report(note);
    const before = await device.fingerprint();
    const executed = await device.execute(action);
    await device.settle();
    unchanged = executed && (await device.fingerprint()) !== before ? 0 : unchanged + 1;
    if (unchanged >= NO_PROGRESS_LIMIT) return stopped("Nothing on screen is changing");
    history.push(executed ? note : `${note} (failed)`);
  }
  return stopped("Step limit reached");
}
