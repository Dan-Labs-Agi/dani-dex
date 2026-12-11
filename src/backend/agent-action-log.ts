import { randomUUID } from "node:crypto";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { TeachAction, TeachSnapshot, TeachVerification } from "@openbot/contracts/ipc";
import { SECRET_PLACEHOLDER, looksSecret } from "./teach-trace-store";
import { verifyStep } from "./teach-step-verify";

/**
 * The app's own agent runs, one JSON line per action, kept raw and lossless. A trainer maps this dump to its
 * own rows; nothing here is shaped for a model. It is a second record, separate from what a human teaches,
 * because an agent's actions never pass through the input tap.
 */

const MAX_VALUE_CHARS = 2000;

/** One thing the agent did, as the driver saw it. */
export interface AgentAction {
  /** The driver tool that was called: click, type_text, press_key, scroll, navigate. */
  tool: string;
  /** The window the driver acted on, when the call named one. */
  windowId?: number;
  /** The process that owns the window, which the driver needs to read it. */
  pid?: number | null;
  /** The call's own arguments, kept raw: the element token, the typed text, the coordinates. */
  args: { [key: string]: unknown };
  /** When the call was answered. */
  at: number;
}

export interface AgentActionRecord {
  session_id: string;
  step_index: number;
  timestamp: number;
  instruction?: string;
  app_name?: string;
  window_title?: string;
  url?: string;
  screen_size?: { width: number; height: number };
  screenshot_ref?: string;
  elements: TeachSnapshot["elements"];
  screen_text: string[];
  chosen_element_id?: string;
  chosen_element_text?: string;
  chosen_element_box?: [number, number, number, number];
  action: { kind: TeachAction; value?: string; x?: number; y?: number };
  verification: TeachVerification;
  step_outcome: "success" | "failed" | "retried";
  retry_of_step_index?: number;
  /** The model that produced the step, when one can be named honestly. Null rather than a guess. */
  produced_by: string | null;
  /** The agent the run belonged to, which is the join key back to its configuration. */
  agent_id: string | null;
  /** The provider that served the model, when it is reachable at the action. */
  provider_id: string | null;
  human_corrected: boolean;
}

const KINDS: Readonly<Record<string, TeachAction>> = {
  click: "click",
  double_click: "double_click",
  right_click: "click",
  type_text: "type",
  press_key: "key",
  hotkey: "key",
  scroll: "scroll",
  navigate: "navigate",
};

const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);
const number = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** The step's action in the terms a training row speaks, with any secret typed into it replaced. */
export function actionOf(action: AgentAction, chosenText?: string): AgentActionRecord["action"] {
  const kind = KINDS[action.tool] ?? "note";
  const raw = text(action.args.text) ?? text(action.args.key) ?? text(action.args.value);
  const result: AgentActionRecord["action"] = { kind };
  if (raw !== undefined) {
    const secret =
      kind === "type" &&
      looksSecret({ action: "type", value: raw, target: { label: chosenText, text: chosenText, role: text(action.args.role) } });
    result.value = secret ? SECRET_PLACEHOLDER : raw.slice(0, MAX_VALUE_CHARS);
  }
  const x = number(action.args.x);
  const y = number(action.args.y);
  if (x !== undefined) result.x = x;
  if (y !== undefined) result.y = y;
  return result;
}

/** The element the driver was told to act on, read out of the snapshot it was read from. */
export function chosenFrom(snapshot: TeachSnapshot | null, token: string | undefined) {
  if (!snapshot || !token) return {};
  const found = snapshot.elements.find((element) => element.id === token);
  if (!found) return {};
  return {
    chosen_element_id: found.id,
    chosen_element_text: found.label,
    ...(found.frame ? { chosen_element_box: found.frame } : {}),
  };
}

/** One jsonl file per session, under the app's own data folder. Nothing here leaves the machine. */
export class AgentActionLog {
  readonly #directory: string;
  readonly #sessionId: string;
  readonly #producedBy: (() => string | null) | null;
  readonly #instruction: string | undefined;
  readonly #agentId: string | undefined;
  readonly #providerId: (() => string | null) | null;
  #index = 0;

  constructor(
    directory: string,
    options: {
      sessionId?: string;
      instruction?: string;
      agentId?: string;
      /** Resolved per record. Absent means the model is not named at all rather than guessed at. */
      producedBy?: () => string | null;
      providerId?: () => string | null;
    } = {},
  ) {
    this.#directory = directory;
    this.#sessionId = options.sessionId ?? randomUUID();
    this.#producedBy = options.producedBy ?? null;
    this.#instruction = options.instruction;
    this.#agentId = options.agentId;
    this.#providerId = options.providerId ?? null;
  }

  get sessionId(): string {
    return this.#sessionId;
  }

  get path(): string {
    return join(this.#directory, `${this.#sessionId}.jsonl`);
  }

  /** Writes one step and returns the line it wrote, so a caller can report exactly what landed. */
  async append(input: {
    action: AgentAction;
    before: TeachSnapshot | null;
    after: TeachSnapshot | null;
    screenshotRef?: string;
    retryOf?: number;
  }): Promise<AgentActionRecord> {
    const after = input.after;
    const token = text(input.action.args.element_token);
    const chosen = chosenFrom(after ?? input.before, token);
    const action = actionOf(input.action, chosen.chosen_element_text);
    const verification = verifyStep({
      action: action.kind,
      target: chosen.chosen_element_text ? { label: chosen.chosen_element_text } : undefined,
      ...(action.value !== undefined ? { value: action.value } : {}),
      before: input.before,
      after,
      now: input.action.at,
    });
    const record: AgentActionRecord = {
      session_id: this.#sessionId,
      step_index: this.#index,
      timestamp: input.action.at,
      ...(this.#instruction ? { instruction: this.#instruction } : {}),
      ...(after?.app ? { app_name: after.app } : {}),
      ...(after?.window ? { window_title: after.window } : {}),
      ...(after?.url ? { url: after.url } : {}),
      ...(after?.width !== undefined && after.height !== undefined
        ? { screen_size: { width: after.width, height: after.height } }
        : {}),
      ...(input.screenshotRef ? { screenshot_ref: input.screenshotRef } : {}),
      elements: after?.elements ?? [],
      screen_text: after?.screenText ?? [],
      ...chosen,
      action,
      verification,
      step_outcome: verification.verified ? "success" : "failed",
      ...(input.retryOf !== undefined ? { retry_of_step_index: input.retryOf } : {}),
      produced_by: this.#producedBy?.() ?? null,
      agent_id: this.#agentId ?? null,
      provider_id: this.#providerId?.() ?? null,
      human_corrected: false,
    };
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    await appendFile(this.path, `${JSON.stringify(record)}\n`, { mode: 0o600 });
    this.#index += 1;
    return record;
  }
}

/**
 * Feeds the log from the driver tap. Every action is followed by one read of the same window, and the read is
 * the step's evidence; the read before it is the previous step's, which is why a session keeps one per window.
 */
export class AgentActionRecorder {
  readonly #log: AgentActionLog;
  readonly #snapshot: (window: { pid: number | null; windowId: number }) => Promise<TeachSnapshot | null>;
  readonly #last = new Map<string, TeachSnapshot>();

  constructor(options: {
    log: AgentActionLog;
    snapshot: (window: { pid: number | null; windowId: number }) => Promise<TeachSnapshot | null>;
  }) {
    this.#log = options.log;
    this.#snapshot = options.snapshot;
  }

  async record(action: AgentAction): Promise<AgentActionRecord | null> {
    const windowId = action.windowId;
    if (windowId === undefined) return null;
    if (!(action.tool in KINDS)) return null;
    const address = { pid: action.pid ?? null, windowId };
    const key = `${address.pid ?? ""}:${windowId}`;
    const before = this.#last.get(key) ?? null;
    let after: TeachSnapshot | null = null;
    try {
      after = await this.#snapshot(address);
    } catch {
      after = null;
    }
    if (after) this.#last.set(key, after);
    return this.#log.append({ action, before, after, ...(after?.screenshot ? { screenshotRef: after.screenshot } : {}) });
  }
}
