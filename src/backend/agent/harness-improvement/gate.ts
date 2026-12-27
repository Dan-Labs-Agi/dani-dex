import { type ArtefactTexts, runEvalTask } from "./eval-runner";
import type { EvalTask } from "./eval-set";
import type { ModelRoute } from "./model-route";
import type { TrajectoryStore } from "./trajectory-store";
import type { EvalOutcome, EvalTaskResult, GateResult } from "./types";

export const DEFAULT_THRESHOLD = 2;
/** A gate on fewer scored tasks than this proves nothing, whatever the delta. */
export const MIN_SCORED_TASKS = 6;

export interface GateOptions {
  proposalId: string;
  heldOutSetId: string;
  tasks: readonly EvalTask[];
  baseline: ArtefactTexts;
  candidate: ArtefactTexts;
  route: ModelRoute;
  store: TrajectoryStore;
  /** How many more held-out tasks the candidate must pass. */
  threshold?: number;
  /** Called after each task so a long run can show progress. */
  onTask?: (done: number, total: number, result: EvalTaskResult) => void;
}

/**
 * The adoption gate: the candidate is adopted only when it passes at least
 * `threshold` more held-out tasks than the current text, no task that passed
 * before now fails, and enough tasks were actually scored for the delta to mean
 * anything.
 */
export async function evaluateGate(options: GateOptions): Promise<GateResult> {
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const baseline = await runSet(options, options.baseline, "baseline");
  const candidate = await runSet(options, options.candidate, "candidate");
  const before = new Map(baseline.results.map((result) => [result.taskId, result]));
  const after = new Map(candidate.results.map((result) => [result.taskId, result]));

  // A task whose run was abandoned on either arm judges nothing: it is dropped
  // from both arms rather than counted as a failure for the candidate.
  const comparable = [...before.keys()].filter((taskId) => {
    const left = before.get(taskId);
    const right = after.get(taskId);
    return left?.scored === true && right?.scored === true;
  });
  const baselinePassed = comparable.filter((taskId) => before.get(taskId)?.passed === true).length;
  const candidatePassed = comparable.filter((taskId) => after.get(taskId)?.passed === true).length;
  const regressions = comparable.filter(
    (taskId) => after.get(taskId)?.passed === false && before.get(taskId)?.passed === true,
  );
  const delta = candidatePassed - baselinePassed;

  const coverageShort = comparable.length < MIN_SCORED_TASKS;
  const adopted = !coverageShort && delta >= threshold && regressions.length === 0;
  const reason = coverageShort
    ? `only ${comparable.length} of ${options.tasks.length} held-out tasks were scored, below the ${MIN_SCORED_TASKS} the gate needs`
    : adopted
      ? `the candidate passed ${candidatePassed}/${comparable.length}, ${delta} more than the current text, with no task going from pass to fail`
      : regressions.length > 0
        ? `the candidate broke ${regressions.join(", ")}`
        : `the candidate passed ${candidatePassed}/${comparable.length} against ${baselinePassed}/${comparable.length}: ${delta} is below the ${threshold} the gate needs`;

  return {
    proposalId: options.proposalId,
    heldOutSetId: options.heldOutSetId,
    baseline: { ...baseline, passed: baselinePassed, total: comparable.length, scored: comparable.length },
    candidate: { ...candidate, passed: candidatePassed, total: comparable.length, scored: comparable.length },
    delta,
    threshold,
    regressions,
    adopted,
    reason,
    evaluatedAt: new Date().toISOString(),
  };
}

async function runSet(options: GateOptions, artefacts: ArtefactTexts, arm: string): Promise<EvalOutcome> {
  const results: EvalTaskResult[] = [];
  let done = 0;
  for (const task of options.tasks) {
    const run = await runEvalTask({
      task,
      artefacts,
      route: options.route,
      store: options.store,
      agentId: `harness-gate-${arm}`,
    });
    const result: EvalTaskResult = {
      taskId: task.id,
      passed: run.outcome.passed === true,
      runId: run.runId,
      detail: run.outcome.reason ?? "",
      scored: run.status !== "abandoned",
    };
    results.push(result);
    done += 1;
    options.onTask?.(done, options.tasks.length, result);
  }
  return {
    artefactVersion: artefacts.version,
    passed: results.filter((result) => result.passed).length,
    total: results.length,
    scored: results.filter((result) => result.scored).length,
    results,
  };
}
