import { describe, expect, it } from "vitest";
import { scoreRuns } from "./failure-classifier";
import { clusterFailures } from "./failure-clusters";
import type { RunRecord } from "./types";

function failingRun(runId: string, taskId: string, seconds: number): RunRecord {
  return {
    version: 1,
    runId,
    agentId: "agent-1",
    taskId,
    taskText: "task",
    model: "m",
    route: "r",
    startedAt: `2026-12-27T00:00:0${seconds}.000Z`,
    endedAt: "2026-12-27T00:00:09.000Z",
    status: "failure",
    outcome: { passed: false, reason: "wrong file" },
    finalAnswer: null,
    steps: [
      { index: 0, at: "2026-12-27T00:00:00.000Z", kind: "tool", tool: "write_file", args: { path: "a" }, ok: true },
    ],
  };
}

describe("clusterFailures", () => {
  it("groups the same failure across runs and keeps both run ids", () => {
    const runs = [failingRun("run-1", "task-a", 1), failingRun("run-2", "task-b", 2)];
    const scores = scoreRuns(runs, {
      "task-a": { requiresBefore: { write_file: ["read_file"] } },
      "task-b": { requiresBefore: { write_file: ["read_file"] } },
    });
    const clusters = clusterFailures(runs, scores);
    const plan = clusters.find((cluster) => cluster.class === "bad_plan");
    expect(plan?.count).toBe(2);
    expect(plan?.runIds).toEqual(["run-1", "run-2"]);
    expect(plan?.taskIds).toEqual(["task-a", "task-b"]);
    expect(plan?.target).toBe("skill");
  });

  it("puts the biggest cluster first", () => {
    const runs = [failingRun("run-1", "task-a", 1), failingRun("run-2", "task-b", 2)];
    const scores = scoreRuns(runs, { "task-a": { requiresBefore: { write_file: ["read_file"] } } });
    const clusters = clusterFailures(runs, scores);
    expect(clusters[0]?.count).toBeGreaterThanOrEqual(clusters[clusters.length - 1]?.count ?? 0);
  });
});
