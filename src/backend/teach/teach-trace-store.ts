import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  DesktopTeachScreen,
  TeachStep,
  TeachStepInput,
  TeachTrace,
  TeachTraceSummary,
} from "@dani-dex/contracts/ipc";
import { z } from "zod";

export const MAX_TEACH_STEPS = 500;
const MAX_TEACH_TRACES = 100;
const MAX_VALUE_CHARS = 500;
const MAX_TEXT_CHARS = 200;
export const SECRET_PLACEHOLDER = "{{secret}}";

const SECRET_WORDS =
  /pass(word|code|phrase)?|\bpin\b|cvv|cvc|security.?code|card.?number|\bssn\b|social.?security|secret|token|api.?key|otp|one.?time|2fa|verification.?code/iu;

const optionalText = z.string().exactOptional();
const optionalNumber = z.number().exactOptional();
const storedTrace = z.looseObject({
  id: z.string(),
  name: z.string(),
  app: optionalText,
  status: z.enum(["recording", "ready"]),
  startedAt: z.number(),
  stoppedAt: optionalNumber,
  screens: z
    .array(
      z.object({
        at: z.number(),
        app: z.string(),
        title: z.string(),
        rows: z.array(z.object({ role: z.string(), name: z.string() })),
      }),
    )
    .exactOptional(),
  steps: z.array(
    z.looseObject({
      index: z.number(),
      at: z.number(),
      action: z.enum(["click", "double_click", "type", "key", "scroll", "select", "navigate", "wait", "note"]),
      app: optionalText,
      window: optionalText,
      target: z
        .looseObject({
          role: optionalText,
          label: optionalText,
          text: optionalText,
          selector: optionalText,
          x: optionalNumber,
          y: optionalNumber,
        })
        .exactOptional(),
      value: optionalText,
      masked: z.boolean().exactOptional(),
      note: optionalText,
      screenshot: optionalText,
    }),
  ),
});

function parseTrace(text: string): TeachTrace {
  return storedTrace.parse(JSON.parse(text));
}

/** The value of a step is hidden when the field looks like a secret, or the text looks like a card number. */
export function looksSecret(step: TeachStepInput): boolean {
  if (step.action !== "type" && step.action !== "select" && step.action !== "key") return false;
  const target = step.target;
  if (target?.role && /password|secure/iu.test(target.role)) return true;
  if (SECRET_WORDS.test(`${target?.label ?? ""} ${target?.text ?? ""} ${target?.selector ?? ""}`)) return true;
  const digits = (step.value ?? "").replace(/[\s-]/gu, "");
  return /^\d{13,19}$/u.test(digits);
}

function clean(input: TeachStepInput, index: number, at: number): TeachStep {
  const masked = looksSecret(input);
  const target = input.target;
  const step: TeachStep = { index, at, action: input.action };
  if (input.app) step.app = input.app.slice(0, MAX_TEXT_CHARS);
  if (input.window) step.window = input.window.slice(0, MAX_TEXT_CHARS);
  if (target) {
    step.target = {
      ...(target.role ? { role: target.role.slice(0, 60) } : {}),
      ...(target.label ? { label: target.label.slice(0, MAX_TEXT_CHARS) } : {}),
      ...(target.text && !masked ? { text: target.text.slice(0, MAX_TEXT_CHARS) } : {}),
      ...(target.selector ? { selector: target.selector.slice(0, MAX_TEXT_CHARS) } : {}),
      ...(target.x !== undefined && Number.isFinite(target.x) ? { x: target.x } : {}),
      ...(target.y !== undefined && Number.isFinite(target.y) ? { y: target.y } : {}),
    };
  }
  if (input.value !== undefined) step.value = masked ? SECRET_PLACEHOLDER : input.value.slice(0, MAX_VALUE_CHARS);
  if (masked) step.masked = true;
  if (input.note) step.note = input.note.slice(0, MAX_VALUE_CHARS);
  if (input.screenshot) step.screenshot = input.screenshot;
  return step;
}

/** Recorded demonstrations, one JSON file each. Nothing a user types into a secret field is ever written. */
export class TeachTraceStore {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
  }

  async start(name: string, app?: string): Promise<TeachTrace> {
    const trimmed = name.trim();
    if (trimmed === "") throw new Error("A name is required.");
    if ((await this.list()).length >= MAX_TEACH_TRACES)
      throw new Error("Too many recorded workflows. Delete one first.");
    const trace: TeachTrace = {
      id: randomUUID(),
      name: trimmed.slice(0, 120),
      ...(app?.trim() ? { app: app.trim().slice(0, MAX_TEXT_CHARS) } : {}),
      status: "recording",
      startedAt: Date.now(),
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

  async stop(id: string, screens?: DesktopTeachScreen[]): Promise<TeachTrace> {
    const trace = await this.get(id);
    if (trace.status === "recording") {
      trace.status = "ready";
      trace.stoppedAt = Date.now();
      if (screens?.length && trace.steps.length) trace.screens = screens;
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
    return parseTrace(text);
  }

  async list(): Promise<TeachTraceSummary[]> {
    const names = await readdir(this.#directory).catch((): string[] => []);
    const summaries: TeachTraceSummary[] = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      try {
        const trace = parseTrace(await readFile(join(this.#directory, name), "utf8"));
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
