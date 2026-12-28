import { describe, expect, it } from "vitest";
import { argumentFamily, scoreRun, stableArgs } from "./failure-classifier";
import type { RunRecord, RunStep } from "./types";

function run(steps: Partial<RunStep>[], answer: string | null, passed: boolean | null): RunRecord {
  return {
    version: 1,
    runId: "run-1",
    agentId: "agent-1",
    taskId: "task-1",
    taskText: "do the task",
    model: "m",
    route: "r",
    startedAt: "2026-12-27T00:00:00.000Z",
    endedAt: "2026-12-27T00:00:01.000Z",
    status: passed === false ? "failure" : "success",
    outcome: { passed, reason: null },
    finalAnswer: answer,
    steps: steps.map((step, index) => ({ index, at: "2026-12-27T00:00:00.000Z", kind: "tool", ...step })),
  };
}

describe("scoreRun", () => {
  it("names a loop when the same call repeats three times", () => {
    const record = run(
      [
        { tool: "write_file", args: { path: "a.txt", content: "x" }, ok: true },
        { tool: "write_file", args: { path: "a.txt", content: "x" }, ok: true },
        { tool: "write_file", args: { path: "a.txt", content: "x" }, ok: true },
      ],
      "done",
      false,
    );
    const score = scoreRun(record);
    expect(score.findings.map((finding) => finding.class)).toContain("loop");
    expect(score.primary).toBe("loop");
  });

  it("names a hallucinated tool from the tool error", () => {
    const score = scoreRun(run([{ tool: "grep", ok: false, errorText: "unknown tool grep" }], "done", false));
    expect(score.findings[0]?.class).toBe("hallucinated_tool");
    expect(score.findings[0]?.target).toBe("tool_hint");
  });

  it("names wrong arguments from an argument error", () => {
    const score = scoreRun(
      run(
        [{ tool: "read_file", ok: false, errorText: 'invalid arguments: read_file needs a "path" string' }],
        null,
        false,
      ),
    );
    expect(score.findings[0]?.class).toBe("wrong_arguments");
    expect(score.findings[0]?.target).toBe("tool_schema");
  });

  it("names a refusal when the answer refuses without a tool call", () => {
    const score = scoreRun(run([], "I cannot do that.", false));
    expect(score.findings.map((finding) => finding.class)).toContain("refusal");
  });

  it("names giving up when the answer says it could not finish", () => {
    const score = scoreRun(run([{ tool: "read_file", ok: true }], "I could not complete the task.", false));
    expect(score.findings.map((finding) => finding.class)).toContain("gave_up_early");
  });

  it("names a bad plan when a write happens without a read first", () => {
    const score = scoreRun(run([{ tool: "write_file", args: { path: "a" }, ok: true }], "done", false), {
      requiresBefore: { write_file: ["read_file"] },
    });
    expect(score.findings.map((finding) => finding.class)).toContain("bad_plan");
  });

  it("names the wrong tool when the task needs a different family", () => {
    const score = scoreRun(run([{ tool: "write_file", ok: true }], "12", false), { expectedTools: ["read_file"] });
    expect(score.findings[0]?.class).toBe("wrong_tool");
  });

  it("finds nothing in a clean run", () => {
    const score = scoreRun(run([{ tool: "read_file", ok: true }], "42", true), {
      expectedTools: ["read_file"],
      needsTools: true,
    });
    expect(score.findings).toEqual([]);
    expect(score.primary).toBeNull();
  });
});

describe("argumentFamily", () => {
  it("keeps the shape of an error and drops the values", () => {
    expect(argumentFamily("no such file: budget_2026.txt")).toBe(argumentFamily("no such file: report_q3.txt"));
  });
});

describe("stableArgs", () => {
  it("gives the same text whatever the key order", () => {
    expect(stableArgs({ a: 1, b: 2 })).toBe(stableArgs({ b: 2, a: 1 }));
  });
});
