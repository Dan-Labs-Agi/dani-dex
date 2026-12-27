import { clusterFailures } from "./failure-clusters";
import { scoreRuns } from "./failure-classifier";
import type { TaskSignals } from "./failure-classifier";
import type { FailureCluster, FailureClass, RunRecord, RunScore } from "./types";

export interface ImprovementReport {
  runs: number;
  passed: number;
  failed: number;
  abandoned: number;
  passRate: number;
  byClass: Partial<Record<FailureClass, number>>;
  clusters: FailureCluster[];
  scores: RunScore[];
  first: string | null;
  last: string | null;
}

export function buildReport(runs: readonly RunRecord[], signals: Record<string, TaskSignals> = {}): ImprovementReport {
  const scores = scoreRuns(runs, signals);
  const byClass: Partial<Record<FailureClass, number>> = {};
  for (const score of scores) {
    for (const finding of score.findings) byClass[finding.class] = (byClass[finding.class] ?? 0) + 1;
  }
  const judged = runs.filter((run) => run.outcome.passed !== null);
  const passed = judged.filter((run) => run.outcome.passed === true).length;
  const times = runs.map((run) => run.startedAt).sort();
  return {
    runs: runs.length,
    passed,
    failed: judged.length - passed,
    abandoned: runs.filter((run) => run.status === "abandoned").length,
    passRate: judged.length === 0 ? 0 : passed / judged.length,
    byClass,
    clusters: clusterFailures(runs, scores),
    scores,
    first: times[0] ?? null,
    last: times[times.length - 1] ?? null,
  };
}

export function renderReport(report: ImprovementReport, title = "Harness runs"): string {
  const lines = [
    `${title}: ${report.runs} runs, ${report.passed} passed, ${report.failed} failed, ${report.abandoned} abandoned`,
    `pass rate: ${(report.passRate * 100).toFixed(1)}%`,
  ];
  const classes = Object.entries(report.byClass).sort((a, b) => b[1] - a[1]);
  if (classes.length > 0) {
    lines.push("failures by class:");
    for (const [name, count] of classes) lines.push(`  ${name}: ${count}`);
  }
  if (report.clusters.length > 0) {
    lines.push("top clusters:");
    for (const cluster of report.clusters.slice(0, 5)) {
      lines.push(`  ${cluster.count}x ${cluster.class} via ${cluster.tool ?? "no tool"} -> fix in ${cluster.target}`);
      for (const example of cluster.examples.slice(0, 2)) lines.push(`    ${example}`);
    }
  }
  return lines.join("\n");
}
