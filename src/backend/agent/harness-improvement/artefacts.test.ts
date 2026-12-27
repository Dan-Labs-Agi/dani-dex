import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ArtefactStore, DEFAULT_ARTEFACTS, isProtectedArtefact } from "./artefacts";
import { clusterFailures } from "./failure-clusters";
import { artefactForCluster } from "./rewriter";
import type { RunRecord } from "./types";

function fresh(): ArtefactStore {
  return new ArtefactStore(mkdtempSync(join(tmpdir(), "artefacts-")), DEFAULT_ARTEFACTS);
}

describe("ArtefactStore", () => {
  it("starts at version 1 and applies a new version with a diff", () => {
    const store = fresh();
    expect(store.version("system_prompt")).toBe(1);
    const applied = store.apply(
      "system_prompt",
      "Read a file before you change it.",
      "rewrite-1",
      "writes without reads",
    );
    expect(applied.version).toBe(2);
    expect(applied.diff).toContain("+Read a file before you change it.");
    expect(store.current("system_prompt")).toBe("Read a file before you change it.");
  });

  it("refuses a protected artefact", () => {
    const store = fresh();
    expect(isProtectedArtefact("safety:approval-rules")).toBe(true);
    expect(() => store.apply("safety:approval-rules", "x", "rewrite-1", "no")).toThrow(/protected/);
  });

  it("refuses an edit that changes nothing", () => {
    const store = fresh();
    const current = store.current("system_prompt");
    expect(() => store.apply("system_prompt", current, "rewrite-1", "no")).toThrow(/identical/);
  });

  it("rolls back to the previous version in one step", () => {
    const store = fresh();
    const original = store.current("system_prompt");
    store.apply("system_prompt", "changed text", "rewrite-1", "because");
    expect(store.rollback("system_prompt").version).toBe(1);
    expect(store.current("system_prompt")).toBe(original);
  });

  it("names the version of every artefact it composes", () => {
    const store = fresh();
    store.apply("skill:task-craft", "read first", "rewrite-1", "because");
    expect(store.texts().version).toBe("prompt@1+skill@2");
  });

  it("reloads its versions from disk", () => {
    const root = mkdtempSync(join(tmpdir(), "artefacts-"));
    new ArtefactStore(root, DEFAULT_ARTEFACTS).apply("skill:task-craft", "keep the header", "rewrite-1", "because");
    expect(new ArtefactStore(root, DEFAULT_ARTEFACTS).current("skill:task-craft")).toBe("keep the header");
  });

  it("fixes a tool it has a hint for in that hint, and an invented tool in the prompt", () => {
    const store = fresh();
    const targetFor = (tool: string) => {
      const run: RunRecord = {
        version: 1,
        runId: "run-1",
        agentId: "a",
        taskId: "t",
        taskText: "",
        model: "m",
        route: "r",
        startedAt: "2026-01-01T00:00:00.000Z",
        endedAt: "2026-01-01T00:00:01.000Z",
        status: "failure",
        outcome: { passed: false, reason: null },
        finalAnswer: null,
        steps: [{ index: 0, at: "2026-01-01T00:00:00.000Z", kind: "tool", tool, ok: true }],
      };
      const finding = { class: "wrong_tool", stepIndex: 0, evidence: "e", target: "tool_hint" } as const;
      const [cluster] = clusterFailures(
        [run],
        [{ runId: "run-1", taskId: "t", passed: false, findings: [finding], primary: "wrong_tool" }],
      );
      return cluster && artefactForCluster(cluster, store);
    };
    expect(targetFor("list_files")).toBe("tool_hint:list_files");
    expect(targetFor("open_browser")).toBe("system_prompt");
  });
});
