import { existsSync } from "node:fs";
import type { ConversationMessage, ConversationTraceStep, ConversationTurnTrace } from "@dani-dex/contracts/ipc";
import { createDaniDexLogger, redactText, toLogValue } from "@dani-dex/logging";
import type { ToolOutcome } from "../turns/turn-traces";
import { RunRecorder } from "./recorder";
import { type RunSummary, TrajectoryStore } from "./trajectory-store";
import type { RunStatus, RunStep } from "./types";

const RETENTION_RUNS = 500;
const logger = createDaniDexLogger("turn-runs");

export interface CaptureTurnInput {
  agentId: string;
  threadId: string | null;
  turnId: string;
  status: string;
  model: string | null;
  provider: string | null;
  trace: ConversationTurnTrace;
  /** The tool name and result of each tool step, by step id. */
  toolOutcomes: ReadonlyMap<string, ToolOutcome>;
  messages: readonly ConversationMessage[];
}

/**
 * The app's own finished turns, kept on this computer to study failures.
 *
 * The evaluation supplies a real check, so its runs carry a true pass or fail. A turn in the app has no
 * check, so its outcome says only what the trace can prove: it finished with no failed tool step, it
 * failed, or a person stopped it, which judges nothing.
 *
 * No method throws: a turn must finish, and a chat must go, whether or not a run can be written.
 */
export class TurnRuns {
  readonly #root: string;
  readonly #enabled: boolean;
  #store: TrajectoryStore | null = null;

  constructor(root: string, enabled = true) {
    this.#root = root;
    this.#enabled = enabled;
  }

  /** Writes one finished turn. `redact` masks the secrets that only the running app knows. */
  capture(input: CaptureTurnInput, redact: (text: string) => string = redactText): string | null {
    if (!this.#enabled) return null;
    return this.#attempt("save", null, () => {
      const masked = (text: string | null) => (text === null ? null : redact(text));
      const ofTurn = input.messages.filter((message) => message.turnId === input.turnId);
      const request = requests(ofTurn);
      const asked = request.length > 0 ? request : requests(input.messages).slice(-1);
      const failed = input.trace.steps.some((step) => step.failed && !step.retried && !step.declined);
      const status: RunStatus =
        input.status === "interrupted" ? "abandoned" : input.status === "failed" || failed ? "failure" : "success";
      const recorder = new RunRecorder(this.#open(), {
        agentId: input.agentId,
        taskText: redact(asked.map((message) => message.text).join("\n")),
        model: input.model ?? "unknown",
        route: input.provider ?? "unknown",
        startedAt: input.trace.startedAt,
        meta: { turnId: input.turnId, source: "app" },
        ...(input.threadId === null ? {} : { threadId: input.threadId }),
        messageIds: [...new Set([...asked, ...ofTurn].map((message) => message.id))],
      });
      for (const [index, step] of input.trace.steps.entries())
        recorder.step(toRunStep(step, index, input.toolOutcomes.get(step.id), redact));
      return recorder.finish({
        status,
        outcome: {
          passed: status === "abandoned" ? null : status === "success",
          reason:
            status === "success"
              ? "the turn finished and no tool step stayed failed"
              : status === "abandoned"
                ? "the turn was interrupted"
                : "the turn failed or a tool step failed",
        },
        finalAnswer: masked(lastAnswerText(ofTurn)),
      }).runId;
    });
  }

  forgetAgent(agentId: string): void {
    this.#forget((run) => run.agentId === agentId);
  }

  forgetThread(threadId: string): void {
    this.#forget((run) => run.threadId === threadId);
  }

  forgetMessage(agentId: string, messageId: string): void {
    this.#forget((run) => run.agentId === agentId && run.messageIds?.includes(messageId) === true);
  }

  #forget(matches: (run: RunSummary) => boolean): void {
    if (this.#store === null && !existsSync(this.#root)) return;
    this.#attempt("delete", 0, () => this.#open().forget(matches));
  }

  #open(): TrajectoryStore {
    this.#store ??= new TrajectoryStore({ root: this.#root, retention: RETENTION_RUNS });
    return this.#store;
  }

  #attempt<Value>(action: string, fallback: Value, work: () => Value): Value {
    try {
      return work();
    } catch (error) {
      logger.warn(`Could not ${action} the record of a finished turn.`, { error: toLogValue(error) });
      return fallback;
    }
  }
}

function toRunStep(
  step: ConversationTraceStep,
  index: number,
  outcome: ToolOutcome | undefined,
  redact: (text: string) => string,
): RunStep {
  const masked = (text: string | null | undefined) => (text == null ? undefined : redact(text));
  const isTool = step.kind === "tool";
  const command = step.command ?? outcome?.shellCommand ?? null;
  return {
    index,
    at: step.startedAt,
    kind: isTool ? "tool" : step.kind === "reasoning" ? "model" : "note",
    tool: isTool ? (outcome?.shell ? "shell" : (outcome?.tool ?? step.app ?? step.activity)) : undefined,
    args: command === null ? undefined : { command: redact(command) },
    resultText: masked(isTool ? outcome?.result : step.text),
    ok: step.failed !== true,
    errorText: masked(step.error),
    ...(step.endedAt === null ? {} : { durationMs: Date.parse(step.endedAt) - Date.parse(step.startedAt) }),
  };
}

/** A turn answers a person, a routine or another agent. */
function isRequest(message: ConversationMessage): boolean {
  return message.author === "user" || message.senderAgentId !== undefined;
}

function requests(messages: readonly ConversationMessage[]): ConversationMessage[] {
  return messages.filter((message) => isRequest(message) && message.text.trim().length > 0);
}

function lastAnswerText(messages: readonly ConversationMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message === undefined || isRequest(message)) continue;
    if ((message.author === "assistant" || message.author === "agent") && message.text.trim().length > 0) {
      return message.text;
    }
  }
  return null;
}
