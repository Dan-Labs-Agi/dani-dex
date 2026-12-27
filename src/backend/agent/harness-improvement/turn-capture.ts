import { homedir } from "node:os";
import { join } from "node:path";
import type { ConversationMessage, ConversationTraceStep, ConversationTurnTrace } from "@dani-dex/contracts/ipc";
import { RunRecorder } from "./recorder";
import { TrajectoryStore } from "./trajectory-store";
import type { RunStatus, RunStep } from "./types";

/**
 * Capture for the app's own turns.
 *
 * The evaluation rig supplies a real check, so its runs carry a true pass or
 * fail. A turn in the app has no task check, so its outcome says only what the
 * trace can prove: the turn finished with no failed tool step, it failed, or it
 * was interrupted. Failure scoring reads the steps either way.
 */
export interface HarnessCaptureConfig {
  root?: string;
  enabled?: boolean;
  retention?: number;
}

let config: Required<HarnessCaptureConfig> = {
  root: process.env.DANI_HARNESS_RUNS ?? join(homedir(), ".dani", "harness-runs"),
  enabled: process.env.DANI_HARNESS_CAPTURE !== "0",
  retention: 500,
};

let store: TrajectoryStore | null = null;

export function configureHarnessCapture(next: HarnessCaptureConfig): void {
  config = { ...config, ...next };
  store = null;
}

export function harnessCaptureRoot(): string {
  return config.root;
}

function captureStore(): TrajectoryStore {
  store ??= new TrajectoryStore({ root: config.root, retention: config.retention });
  return store;
}

export interface CaptureTurnInput {
  agentId: string;
  turnId: string;
  status: string;
  model: string | null;
  trace: ConversationTurnTrace;
  messages: readonly ConversationMessage[];
}

/**
 * Writes one finished turn to the run store. Returns the run id, or null when
 * capture is off or the turn cannot be read. Never throws: a turn must finish
 * whether or not its record can be written.
 */
export function captureTurnTrace(input: CaptureTurnInput): string | null {
  if (!config.enabled) return null;
  try {
    const taskText = lastUserText(input.messages) ?? "";
    const answer = lastAnswerText(input.messages);
    const steps = input.trace.steps.map((step, index) => toRunStep(step, index));
    const failed = steps.some((step) => step.ok === false);
    const status: RunStatus =
      input.status === "interrupted" ? "abandoned" : input.status === "failed" || failed ? "failure" : "success";
    const recorder = new RunRecorder(captureStore(), {
      agentId: input.agentId,
      taskText,
      model: input.model ?? "unknown",
      route: "app",
      taskId: null,
      meta: { turnId: input.turnId, source: "app" },
    });
    for (const step of steps) recorder.step({ ...step });
    const record = recorder.finish({
      status,
      outcome: {
        passed: status === "success",
        reason:
          status === "success"
            ? "the turn finished with no failed tool step"
            : status === "abandoned"
              ? "the turn was interrupted"
              : "the turn failed or a tool step failed",
      },
      finalAnswer: answer,
    });
    return record.runId;
  } catch {
    return null;
  }
}

function toRunStep(step: ConversationTraceStep, index: number): RunStep {
  const isTool = step.kind === "tool";
  return {
    index,
    at: step.startedAt,
    kind: isTool ? "tool" : step.kind === "reasoning" ? "model" : "note",
    tool: isTool ? (step.activity ?? step.app ?? undefined) : undefined,
    args: step.command === undefined ? undefined : { command: step.command },
    resultText: step.text,
    ok: step.failed === true ? false : true,
    errorText: step.error,
  };
}

function lastUserText(messages: readonly ConversationMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.author === "user" && message.text.trim().length > 0) return message.text;
  }
  return null;
}

function lastAnswerText(messages: readonly ConversationMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message === undefined) continue;
    if ((message.author === "assistant" || message.author === "agent") && message.text.trim().length > 0) {
      return message.text;
    }
  }
  return null;
}
