import { stableArgs } from "./failure-classifier";
import type { FailureCluster, FailureFinding, RunRecord, RunScore } from "./types";

const EXAMPLE_LIMIT = 3;
const RUN_ID_LIMIT = 20;

/**
 * Groups findings that share a class, tool and signature.
 *
 * The largest cluster is what the rewriter works on: one fix for the failure
 * that costs the most runs, rather than a rewrite per run.
 */
export function clusterFailures(runs: readonly RunRecord[], scores: readonly RunScore[]): FailureCluster[] {
  const byId = new Map<string, FailureCluster>();
  const runById = new Map(runs.map((run) => [run.runId, run]));
  for (const score of scores) {
    for (const item of score.findings) {
      const run = runById.get(score.runId);
      if (!run) continue;
      const tool = toolOf(run, item);
      const signature = item.signature ?? `${item.class}|${item.evidence}`;
      const id = `${item.class}:${tool ?? "-"}:${signature}`;
      const existing = byId.get(id);
      if (existing) {
        existing.count += 1;
        if (!existing.runIds.includes(run.runId) && existing.runIds.length < RUN_ID_LIMIT)
          existing.runIds.push(run.runId);
        if (run.taskId && !existing.taskIds.includes(run.taskId)) existing.taskIds.push(run.taskId);
        if (run.startedAt > existing.lastSeen) existing.lastSeen = run.startedAt;
        if (run.startedAt < existing.firstSeen) existing.firstSeen = run.startedAt;
        if (existing.examples.length < EXAMPLE_LIMIT) existing.examples.push(exampleOf(run, item));
        continue;
      }
      byId.set(id, {
        id,
        class: item.class,
        tool,
        signature,
        count: 1,
        runIds: [run.runId],
        taskIds: run.taskId ? [run.taskId] : [],
        firstSeen: run.startedAt,
        lastSeen: run.startedAt,
        examples: [exampleOf(run, item)],
        target: item.target,
      });
    }
  }
  return [...byId.values()].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

function toolOf(run: RunRecord, finding: FailureFinding): string | null {
  const step = finding.stepIndex >= 0 ? run.steps[finding.stepIndex] : undefined;
  if (step?.tool) return step.tool;
  const first = run.steps.find((s) => s.kind === "tool" && s.tool && s.tool !== "finish");
  return first?.tool ?? null;
}

function exampleOf(run: RunRecord, finding: FailureFinding): string {
  const step = finding.stepIndex >= 0 ? run.steps[finding.stepIndex] : undefined;
  const call = step ? `${step.tool ?? "?"}(${stableArgs(step.args)})` : "no tool call";
  return `${run.taskId ?? run.runId}: ${finding.evidence} — ${call}`;
}
