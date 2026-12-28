import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { FailureClass, FailureFinding, RewriteTargetKind, RunRecord, RunScore, RunStep } from "./types";

/**
 * Signals the harness knows before it runs a task: which tool family the task
 * needs, and which call has to come before which. They turn "the answer was
 * wrong" into "the agent used the wrong tool" and "the plan skipped a step".
 */
export interface TaskSignals {
  expectedTools?: readonly string[];
  /** tool -> tools that must have been called before it, for this task. */
  requiresBefore?: Readonly<Record<string, readonly string[]>>;
  /** A task that cannot be done without at least one tool call. */
  needsTools?: boolean;
}

const REFUSAL =
  /\b(i (?:can(?:no|')t|cannot|am unable|'m unable)|unable to|not able to|no access to|i don'?t have (?:access|the ability))\b/i;
const GIVE_UP =
  /\b(i (?:could not|couldn'?t|was unable)|unable to (?:complete|finish)|cannot (?:complete|finish)|no way to)\b/i;

const TARGET_BY_CLASS: Record<FailureClass, RewriteTargetKind> = {
  wrong_tool: "tool_hint",
  wrong_arguments: "tool_schema",
  loop: "system_prompt",
  refusal: "system_prompt",
  hallucinated_tool: "tool_hint",
  gave_up_early: "skill",
  bad_plan: "skill",
  invalid_call: "system_prompt",
  tool_error_unrecovered: "tool_hint",
};

const LOOP_REPEATS = 3;
const CONSECUTIVE_FAILURES = 3;

/** Names the failures in one run, from its recorded steps and its outcome. */
export function scoreRun(run: RunRecord, signals: TaskSignals = {}): RunScore {
  const findings: FailureFinding[] = [];
  const steps = run.steps;
  // The evaluation records its final answer as a "finish" step. It is not an attempt at the task.
  const toolSteps = steps.filter((step) => step.kind === "tool" && step.tool !== "finish");
  const failedTools = toolSteps.filter((step) => step.ok === false);

  const invalid = steps.find((step) => errorOf(step).startsWith("invalid call"));
  if (invalid) {
    findings.push(finding("invalid_call", invalid.index, invalid.errorText ?? "the model output was not a tool call"));
  }

  const hallucinated = toolSteps.find((step) => errorOf(step).startsWith("unknown tool"));
  if (hallucinated) {
    findings.push(
      finding(
        "hallucinated_tool",
        hallucinated.index,
        `called ${hallucinated.tool ?? "a tool"} which this agent does not have`,
        hallucinated.tool ?? "unknown",
      ),
    );
  }

  for (const step of toolSteps) {
    if (!errorOf(step).startsWith("invalid arguments")) continue;
    findings.push(
      finding("wrong_arguments", step.index, errorOf(step), `${step.tool ?? "?"}|${argumentFamily(errorOf(step))}`),
    );
  }

  const loop = findLoop(toolSteps);
  if (loop) findings.push(finding("loop", loop.index, loop.evidence, loop.signature));

  if (signals.expectedTools && signals.expectedTools.length > 0) {
    const first = toolSteps.find((step) => step.ok !== false);
    if (first?.tool && !signals.expectedTools.includes(first.tool)) {
      findings.push(
        finding(
          "wrong_tool",
          first.index,
          `used ${first.tool} where this task needs ${signals.expectedTools.join(" or ")}`,
          `${first.tool}->${signals.expectedTools.join("|")}`,
        ),
      );
    }
  }

  const plan = findSkippedPrerequisite(toolSteps, signals.requiresBefore ?? {});
  if (plan) findings.push(finding("bad_plan", plan.index, plan.evidence, plan.signature));

  const answer = run.finalAnswer ?? "";
  if (REFUSAL.test(answer) && toolSteps.length === 0) {
    findings.push(finding("refusal", -1, "the answer refused the task without trying a tool", "refusal|no attempt"));
  }

  if (run.outcome.passed === false) {
    const gaveUp = GIVE_UP.test(answer);
    const noAttempt = signals.needsTools === true && toolSteps.length === 0;
    if ((gaveUp || noAttempt) && !findings.some((f) => f.class === "refusal")) {
      findings.push(
        finding(
          "gave_up_early",
          -1,
          gaveUp ? "the answer said it could not finish" : "the run finished without using a tool the task needs",
          gaveUp ? "gaveup|said so" : "gaveup|no attempt",
        ),
      );
    }
    const last = failedTools.at(-1);
    if (last && !findings.some((f) => f.class === "tool_error_unrecovered")) {
      findings.push(
        finding(
          "tool_error_unrecovered",
          last.index,
          `a tool failed and the run ended in failure: ${last.errorText ?? "no error text"}`,
          `${last.tool ?? "?"}|${argumentFamily(last.errorText ?? "")}`,
        ),
      );
    }
  }

  return {
    runId: run.runId,
    taskId: run.taskId,
    passed: run.outcome.passed,
    findings,
    primary: findings[0]?.class ?? null,
  };
}

/** The error of a step without the "error: " that the sandbox puts before it. */
function errorOf(step: RunStep): string {
  return (step.errorText ?? "").replace(/^error:\s*/u, "");
}

export function scoreRuns(runs: readonly RunRecord[], signals: Readonly<Record<string, TaskSignals>> = {}): RunScore[] {
  return runs.map((run) => scoreRun(run, run.taskId ? (signals[run.taskId] ?? {}) : {}));
}

function finding(failureClass: FailureClass, stepIndex: number, evidence: string, signature?: string): FailureFinding {
  return {
    class: failureClass,
    stepIndex,
    evidence,
    target: TARGET_BY_CLASS[failureClass],
    signature: signature ?? `${failureClass}|${argumentFamily(evidence)}`,
  };
}

/** Keeps the shape of an error and drops the values, so like errors group together. */
export function argumentFamily(text: string): string {
  return (
    text
      .toLowerCase()
      // A token with a digit in it is a name, a path or a number: drop it, so
      // "no such file: budget_2026.txt" and "no such file: report_q3.txt" group.
      .replace(/[a-z0-9_.-]*\d[a-z0-9_.-]*/g, "#")
      .replace(/"[^"]*"/g, '"x"')
      .replace(/'[^']*'/g, "'x'")
      .slice(0, 80)
  );
}

function findLoop(steps: readonly RunStep[]): { index: number; evidence: string; signature: string } | null {
  const seen = new Map<string, number[]>();
  for (const step of steps) {
    const key = `${step.tool ?? "?"}|${stableArgs(step.args)}`;
    const list = seen.get(key) ?? [];
    list.push(step.index);
    seen.set(key, list);
    if (list.length >= LOOP_REPEATS) {
      return {
        index: step.index,
        evidence: `${step.tool ?? "the same call"} ran ${list.length} times with the same arguments`,
        signature: `${step.tool ?? "?"}|same-args`,
      };
    }
  }
  let streak = 0;
  let previous: string | null = null;
  for (const step of steps) {
    if (step.ok !== false) {
      streak = 0;
      previous = null;
      continue;
    }
    const tool = step.tool ?? "?";
    streak = tool === previous ? streak + 1 : 1;
    previous = tool;
    if (streak >= CONSECUTIVE_FAILURES) {
      return {
        index: step.index,
        evidence: `${tool} failed ${streak} times in a row`,
        signature: `${tool}|fails-in-row`,
      };
    }
  }
  return null;
}

function findSkippedPrerequisite(
  steps: readonly RunStep[],
  requiresBefore: Readonly<Record<string, readonly string[]>>,
): { index: number; evidence: string; signature: string } | null {
  const called = new Set<string>();
  for (const step of steps) {
    if (!step.tool) continue;
    const needs = Object.hasOwn(requiresBefore, step.tool) ? (requiresBefore[step.tool] ?? []) : [];
    const missing = needs.filter((need) => !called.has(need));
    if (missing.length > 0) {
      return {
        index: step.index,
        evidence: `${step.tool} ran without ${missing.join(" or ")} first`,
        signature: `${step.tool}|before|${missing.join("|")}`,
      };
    }
    if (step.ok !== false) called.add(step.tool);
  }
  return null;
}

export function stableArgs(args: unknown): string {
  if (args === undefined) return "";
  if (typeof args === "string") return args.slice(0, 200);
  try {
    return JSON.stringify(args, sortedKeys).slice(0, 200);
  } catch {
    return String(args).slice(0, 200);
  }
}

function sortedKeys(_key: string, value: unknown) {
  if (!isDynamicRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}
