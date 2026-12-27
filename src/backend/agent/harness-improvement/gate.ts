import { type ArtefactTexts, runEvalTask } from "./eval-runner";
import type { EvalTask } from "./eval-set";
import type { ModelRoute } from "./model-route";
import type { TrajectoryStore } from "./trajectory-store";
import type { EvalOutcome, EvalTaskResult, GateResult } from "./types";

export const DEFAULT_THRESHOLD = 2;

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
 * `threshold` more held-out tasks than the current text and no task that
 * passed before now fails.
 */
export async function evaluateGate(options: GateOptions): Promise<GateResult> {
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const baseline = await runSet(options, options.baseline, "baseline");
  const candidate = await runSet(options, options.candidate, "candidate");
  const before = new Map(baseline.results.map((result) => [result.taskId, result.passed]));
  const regressions = candidate.results
    .filter((result) => result.passed === false && before.get(result.taskId) === true)
    .map((result) => result.taskId);
  const delta = candidate.passed - baseline.passed;
  const adopted = delta >= threshold && regressions.length === 0;
  const reason = adopted
    ? `the candidate passed ${candidate.passed}/${candidate.total}, ${delta} more than the current text, with no task going from pass to fail`
    : delta < threshold
      ? `the candidate passed ${candidate.passed}/${candidate.total} against ${baseline.passed}/${baseline.total}: ${delta} is below the ${threshold} the gate needs`
      : `the candidate broke ${regressions.join(", ")}`;
  return {
    proposalId: options.proposalId,
    heldOutSetId: options.heldOutSetId,
    baseline,
    candidate,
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
    };
    results.push(result);
    done += 1;
    options.onTask?.(done, options.tasks.length, result);
  }
  return { artefactVersion: artefacts.version, passed: results.filter((r) => r.passed).length, total: results.length, results };
}
