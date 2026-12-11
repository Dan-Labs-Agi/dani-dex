import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  TeachElement,
  TeachSnapshot,
  TeachStep,
  TeachStepInput,
  TeachStepOutcome,
  TeachTrace,
  TeachTraceSummary,
  TeachVerification,
} from "@openbot/contracts/ipc";

export const MAX_TEACH_STEPS = 500;
export const MAX_TEACH_TRACES = 100;
const MAX_VALUE_CHARS = 500;
const MAX_SNAPSHOT_ELEMENTS = 400;
const MAX_SCREEN_LINES = 400;
const MAX_INSTRUCTION_CHARS = 2000;
const MAX_TEXT_CHARS = 200;
export const SECRET_PLACEHOLDER = "{{secret}}";

const SECRET_WORDS =
  /pass(word|code|phrase)?|\bpin\b|cvv|cvc|security.?code|card.?number|\bssn\b|social.?security|secret|token|api.?key|otp|one.?time|2fa|verification.?code/iu;

/** The value of a step is hidden when the field looks like a secret, or the text looks like a card number. */
export function looksSecret(step: TeachStepInput): boolean {
  if (step.action !== "type" && step.action !== "select" && step.action !== "key") return false;
  const target = step.target;
  if (target?.role && /password|secure/iu.test(target.role)) return true;
  if (SECRET_WORDS.test(`${target?.label ?? ""} ${target?.text ?? ""} ${target?.selector ?? ""}`)) return true;
  const digits = (step.value ?? "").replace(/[\s-]/gu, "");
  return /^\d{13,19}$/u.test(digits);
}

function clip(text: string | undefined, max: number): string | undefined {
  return text === undefined ? undefined : text.slice(0, max);
}

/** A field whose name says it holds a secret has its own text dropped from the snapshot as well as from the step. */
function secretElement(element: TeachElement): boolean {
  if (/password|secure/iu.test(element.role)) return true;
  return SECRET_WORDS.test(element.label);
}

function cleanSnapshot(snapshot: TeachSnapshot | undefined): TeachSnapshot | undefined {
  if (!snapshot) return undefined;
  const elements: TeachElement[] = [];
  for (const element of snapshot.elements.slice(0, MAX_SNAPSHOT_ELEMENTS)) {
    const clean: TeachElement = {
      id: element.id.slice(0, 120),
      role: element.role.slice(0, 60),
      label: secretElement(element) ? "" : element.label.slice(0, MAX_TEXT_CHARS),
    };
    if (element.frame) clean.frame = element.frame;
    if (element.screenshotFrame) clean.screenshotFrame = element.screenshotFrame;
    if (element.frameScale !== undefined) clean.frameScale = element.frameScale;
    if (element.enabled !== undefined) clean.enabled = element.enabled;
    if (element.visible !== undefined) clean.visible = element.visible;
    elements.push(clean);
  }
  const text: string[] = [];
  for (const line of snapshot.screenText.slice(0, MAX_SCREEN_LINES)) {
    const clipped = line.slice(0, MAX_TEXT_CHARS);
    if (SECRET_WORDS.test(clipped)) continue;
    text.push(clipped);
  }
  const cleaned: TeachSnapshot = { at: snapshot.at, elements, screenText: text };
  if (snapshot.app) cleaned.app = snapshot.app.slice(0, MAX_TEXT_CHARS);
  if (snapshot.window) cleaned.window = snapshot.window.slice(0, MAX_TEXT_CHARS);
  if (snapshot.url) cleaned.url = snapshot.url.slice(0, MAX_VALUE_CHARS);
  if (snapshot.width !== undefined) cleaned.width = snapshot.width;
  if (snapshot.height !== undefined) cleaned.height = snapshot.height;
  if (snapshot.screenshot) cleaned.screenshot = snapshot.screenshot.slice(0, MAX_TEXT_CHARS * 4);
  return cleaned;
}

function cleanVerification(verification: TeachVerification | undefined): TeachVerification | undefined {
  if (!verification) return undefined;
  return {
    verified: verification.verified,
    method: verification.method,
    ...(verification.observed ? { observed: verification.observed.slice(0, MAX_VALUE_CHARS) } : {}),
    ...(verification.evidenceStep !== undefined ? { evidenceStep: verification.evidenceStep } : {}),
    at: verification.at,
  };
}

function clean(input: TeachStepInput, index: number, at: number): TeachStep {
  const masked = looksSecret(input);
  const target = input.target;
  const step: TeachStep = { index, at, action: input.action };
  if (input.app) step.app = clip(input.app, MAX_TEXT_CHARS) as string;
  if (input.window) step.window = clip(input.window, MAX_TEXT_CHARS) as string;
  if (target) {
    step.target = {
      ...(target.role ? { role: clip(target.role, 60) as string } : {}),
      ...(target.label ? { label: clip(target.label, MAX_TEXT_CHARS) as string } : {}),
      ...(target.text && !masked ? { text: clip(target.text, MAX_TEXT_CHARS) as string } : {}),
      ...(target.selector ? { selector: clip(target.selector, MAX_TEXT_CHARS) as string } : {}),
      ...(Number.isFinite(target.x) ? { x: target.x as number } : {}),
      ...(Number.isFinite(target.y) ? { y: target.y as number } : {}),
    };
  }
  if (input.value !== undefined) step.value = masked ? SECRET_PLACEHOLDER : (clip(input.value, MAX_VALUE_CHARS) as string);
  if (masked) step.masked = true;
  if (input.note) step.note = clip(input.note, MAX_VALUE_CHARS) as string;
  if (input.screenshot) step.screenshot = input.screenshot;
  const snapshot = cleanSnapshot(input.snapshot);
  if (snapshot) step.snapshot = snapshot;
  const verification = cleanVerification(input.verification);
  if (verification) step.verification = verification;
  if (input.outcome) step.outcome = input.outcome;
  if (input.retryOf !== undefined) step.retryOf = input.retryOf;
  if (input.producedBy) step.producedBy = input.producedBy.slice(0, 120);
  return step;
}

/** Recorded demonstrations, one JSON file each. Nothing a user types into a secret field is ever written. */
export class TeachTraceStore {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
  }

  async start(name: string, app?: string, instruction?: string): Promise<TeachTrace> {
    const trimmed = name.trim();
    if (trimmed === "") throw new Error("A name is required.");
    if ((await this.list()).length >= MAX_TEACH_TRACES) throw new Error("Too many recorded workflows. Delete one first.");
    const trace: TeachTrace = {
      id: randomUUID(),
      name: trimmed.slice(0, 120),
      ...(app?.trim() ? { app: app.trim().slice(0, MAX_TEXT_CHARS) } : {}),
      status: "recording",
      startedAt: Date.now(),
      instruction: (instruction?.trim() || trimmed).slice(0, MAX_INSTRUCTION_CHARS),
      producedBy: "human",
      steps: [],
    };
    await this.#write(trace);
    return trace;
  }

  async append(id: string, input: TeachStepInput): Promise<TeachTrace> {
    const trace = await this.get(id);
    if (trace.status !== "recording") throw new Error("This recording is finished.");
    if (trace.steps.length >= MAX_TEACH_STEPS) throw new Error("This recording has too many steps.");
    trace.steps.push(clean(input, trace.steps.length, Date.now() - trace.startedAt));
    await this.#write(trace);
    return trace;
  }

  /** Puts the path of a step's frame on that step. The frame itself is written by the frame store. */
  async attachScreenshot(id: string, index: number, path: string): Promise<TeachTrace> {
    const trace = await this.get(id);
    const step = trace.steps.find((candidate) => candidate.index === index);
    if (!step) throw new Error("That step does not exist.");
    step.screenshot = path.slice(0, MAX_TEXT_CHARS * 4);
    await this.#write(trace);
    return trace;
  }

  /**
   * Puts what the window looked like after a step, and what that proves, on the step. The picture and the element
   * list come from one read, so the record never pairs a picture with an element list from another moment.
   */
  async attachEvidence(
    id: string,
    index: number,
    evidence: {
      snapshot: TeachSnapshot;
      verification?: TeachVerification;
      outcome?: TeachStepOutcome;
      screenshot?: string;
    },
  ): Promise<TeachTrace> {
    const trace = await this.get(id);
    const step = trace.steps.find((candidate) => candidate.index === index);
    if (!step) throw new Error("That step does not exist.");
    const snapshot = cleanSnapshot(evidence.snapshot);
    if (snapshot) step.snapshot = snapshot;
    const verification = cleanVerification(evidence.verification);
    if (verification) step.verification = verification;
    if (evidence.outcome) step.outcome = evidence.outcome;
    if (evidence.screenshot) step.screenshot = evidence.screenshot.slice(0, MAX_TEXT_CHARS * 4);
    await this.#write(trace);
    return trace;
  }

  async stop(id: string): Promise<TeachTrace> {
    const trace = await this.get(id);
    if (trace.status === "recording") {
      trace.status = "ready";
      trace.stoppedAt = Date.now();
      trace.sessionOutcome = trace.steps.length > 0 ? "completed" : "abandoned";
      await this.#write(trace);
    }
    return trace;
  }

  async get(id: string): Promise<TeachTrace> {
    this.#checkId(id);
    let text: string;
    try {
      text = await readFile(this.#path(id), "utf8");
    } catch {
      throw new Error("That recording does not exist.");
    }
    return JSON.parse(text) as TeachTrace;
  }

  async list(): Promise<TeachTraceSummary[]> {
    const names = await readdir(this.#directory).catch(() => [] as string[]);
    const summaries: TeachTraceSummary[] = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      try {
        const trace = JSON.parse(await readFile(join(this.#directory, name), "utf8")) as TeachTrace;
        summaries.push({
          id: trace.id,
          name: trace.name,
          ...(trace.app ? { app: trace.app } : {}),
          status: trace.status,
          startedAt: trace.startedAt,
          stepCount: trace.steps.length,
        });
      } catch {}
    }
    return summaries.sort((a, b) => b.startedAt - a.startedAt);
  }

  async remove(id: string): Promise<void> {
    this.#checkId(id);
    await rm(this.#path(id), { force: true });
  }

  #checkId(id: string): void {
    if (!/^[0-9a-f-]{36}$/u.test(id)) throw new Error("That recording does not exist.");
  }

  #path(id: string): string {
    return join(this.#directory, `${id}.json`);
  }

  async #write(trace: TeachTrace): Promise<void> {
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.#path(trace.id)}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(trace, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, this.#path(trace.id));
  }
}
