import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import {
  type AgentStepProgress,
  CONVERSATION_MEMORY_CHANGES_ITEM_TYPE,
  CONVERSATION_PLAN_ITEM_TYPE,
  CONVERSATION_SUBAGENTS_ITEM_TYPE,
  CONVERSATION_TRACE_STEP_LIMIT,
  CONVERSATION_TRACE_TEXT_LIMIT,
  type ConversationMessage,
  type ConversationTraceStep,
  type ConversationTraceStepKind,
  type ConversationTurnTrace,
} from "@dani-dex/contracts/ipc";
import { redactText } from "@dani-dex/logging";
import type { ToolStepEnd } from "../conversation/thread-items";

export interface ToolOutcome {
  tool: string | null;
  result: string | null;
  shell: boolean;
  /** The command line of a shell step. Not every provider puts it on the step itself. */
  shellCommand?: string | null;
}

export interface AnsweredCall {
  turnId: string;
  itemId: string | null;
  callId: string | null;
}

interface ToolTry {
  tool: string | null;
  earlierFailures: readonly string[];
}

interface RunningTrace {
  startedAt: string;
  steps: Map<string, ConversationTraceStep>;
  outcomes: Map<string, ToolOutcome>;
  tries: Map<string, ToolTry>;
  toolFailures: Set<string>;
  declinedItems: Set<string>;
}

export class TurnTraces {
  readonly #turns = new Map<string, RunningTrace>();

  begin(turnId: string, startedAt: string): void {
    this.#turns.set(turnId, {
      startedAt,
      steps: new Map(),
      outcomes: new Map(),
      tries: new Map(),
      toolFailures: new Set(),
      declinedItems: new Set(),
    });
  }

  observe(
    turnId: string,
    itemId: string,
    kind: ConversationTraceStepKind,
    event: {
      completed: boolean;
      failed?: boolean;
      text?: string | null;
      command?: string | null;
      activity?: string | null;
      app?: string | null;
      recipientAgentIds?: string[] | null;
      error?: string | null;
      sameTool?: string | null;
      end?: ToolStepEnd | null;
      tool?: string | null;
      result?: string | null;
      shell?: boolean;
      shellCommand?: string | null;
    },
  ): void {
    const trace = this.#turns.get(turnId);
    if (!trace || !itemId || itemId.length > INPUT_LIMITS.identifier) return;
    const now = new Date().toISOString();
    let step = trace.steps.get(itemId);
    if (!step) {
      step = { id: itemId, kind, startedAt: now, endedAt: null };
      trace.steps.set(itemId, step);
    }
    if (step.kind !== "tool") step.kind = kind;
    if (step.kind === "tool") this.#observeTry(trace, step, event.sameTool ?? null, event.end ?? null);
    if (kind === "tool" && step.text === undefined && event.text)
      step.text = event.text.slice(0, CONVERSATION_TRACE_TEXT_LIMIT);
    const command = event.command?.trim();
    if (kind === "tool" && step.command === undefined && command)
      step.command = redactText(command).slice(0, CONVERSATION_TRACE_TEXT_LIMIT);
    if (kind === "tool" && step.activity === undefined && event.activity) step.activity = event.activity;
    if (kind === "tool" && step.app === undefined && event.app) step.app = event.app;
    if (kind === "tool" && step.recipientAgentIds === undefined && event.recipientAgentIds?.length)
      step.recipientAgentIds = [...event.recipientAgentIds];
    if (kind === "tool" && step.error === undefined && event.error) step.error = event.error;
    if (event.completed && step.endedAt === null) step.endedAt = now;
    if (event.completed && event.failed) step.failed = true;
    if (step.kind === "tool" && event.shell !== undefined) {
      const outcome = trace.outcomes.get(itemId);
      trace.outcomes.set(itemId, {
        tool: outcome?.tool ?? event.tool ?? null,
        result: event.result ?? outcome?.result ?? null,
        shell: event.shell === true || outcome?.shell === true,
        shellCommand: outcome?.shellCommand ?? event.shellCommand ?? null,
      });
    }
  }

  #observeTry(trace: RunningTrace, step: ConversationTraceStep, tool: string | null, end: ToolStepEnd | null): void {
    const known = trace.tries.get(step.id) ?? { tool, earlierFailures: [...trace.toolFailures] };
    const attempt = { ...known, tool: known.tool ?? tool };
    trace.tries.set(step.id, attempt);
    if (trace.declinedItems.delete(step.id) || end === "declined") step.declined = true;
    if (end === "failed") trace.toolFailures.add(step.id);
    if (end !== "worked" || step.declined || attempt.tool === null) return;
    for (const id of attempt.earlierFailures) {
      const failed = trace.steps.get(id);
      if (failed && !failed.declined && trace.tries.get(id)?.tool === attempt.tool) failed.retried = true;
    }
  }

  isDeclined(turnId: string, itemId: string | null): boolean {
    const trace = this.#turns.get(turnId);
    if (!trace || itemId === null) return false;
    return trace.declinedItems.has(itemId) || trace.steps.get(itemId)?.declined === true;
  }

  decline(call: AnsweredCall): void {
    const trace = this.#turns.get(call.turnId);
    if (!trace) return;
    const step = calledStep(trace, call);
    if (step) step.declined = true;
    else if (call.itemId) trace.declinedItems.add(call.itemId);
  }

  answer(call: AnsweredCall, question: { id: string; text: string }): string | null {
    const trace = this.#turns.get(call.turnId);
    if (!trace || calledStep(trace, call)) return null;
    const stepId = call.itemId ?? question.id;
    this.observe(call.turnId, stepId, "tool", { completed: false, text: question.text, activity: "working" });
    return stepId;
  }

  progress(turnId: string, stepId: string | null): AgentStepProgress {
    const trace = this.#turns.get(turnId);
    if (!trace) return {};
    const step = stepId === null ? undefined : trace.steps.get(stepId);
    return {
      steps: trace.tries.size,
      startedAt: trace.startedAt,
      ...(step?.kind === "tool"
        ? {
            stepId: step.id,
            ...(step.activity ? { stepActivity: step.activity } : {}),
            ...(step.app ? { app: step.app } : {}),
            ...(step.endedAt === null ? {} : { ended: true }),
            ...(step.declined ? { declined: true } : trace.toolFailures.has(step.id) ? { failed: true } : {}),
          }
        : {}),
    };
  }

  toolOutcomes(turnId: string): ReadonlyMap<string, ToolOutcome> {
    return this.#turns.get(turnId)?.outcomes ?? new Map();
  }

  take(turnId: string, endedAt: string): ConversationTurnTrace | null {
    const trace = this.#turns.get(turnId);
    this.#turns.delete(turnId);
    if (!trace) return null;
    for (const id of trace.toolFailures) {
      const step = trace.steps.get(id);
      if (step && !step.declined && !step.retried) step.failedForGood = true;
    }
    return {
      startedAt: trace.startedAt,
      endedAt,
      steps: [...trace.steps.values()].slice(0, CONVERSATION_TRACE_STEP_LIMIT),
      stepCount: trace.tries.size,
    };
  }

  drop(turnId: string): void {
    this.#turns.delete(turnId);
  }

  clear(): void {
    this.#turns.clear();
  }
}

function calledStep(trace: RunningTrace, call: AnsweredCall): ConversationTraceStep | null {
  const named = trace.steps.get(call.itemId ?? call.callId ?? "");
  if (named || call.itemId) return named ?? null;
  return [...trace.steps.values()].findLast((step) => step.kind === "tool" && step.endedAt === null) ?? null;
}

export function traceMessage(
  messages: readonly ConversationMessage[],
  turnId: string,
): ConversationMessage | undefined {
  let thinking: ConversationMessage | undefined;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.author !== "assistant" || message.turnId !== turnId) continue;
    if (message.itemType === "commentary") {
      thinking ??= message;
      continue;
    }
    if (
      message.itemType === "question_prompt" ||
      message.itemType === CONVERSATION_PLAN_ITEM_TYPE ||
      message.itemType === CONVERSATION_SUBAGENTS_ITEM_TYPE ||
      message.itemType === CONVERSATION_MEMORY_CHANGES_ITEM_TYPE
    )
      continue;
    if (message.text.trim()) return message;
  }
  return thinking;
}
