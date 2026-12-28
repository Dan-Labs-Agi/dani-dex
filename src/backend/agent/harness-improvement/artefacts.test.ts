import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ArtefactStore, DEFAULT_ARTEFACTS, isProtectedArtefact, withProposal } from "./artefacts";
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
    expect(store.rollback("system_prompt").restored).toBe(original);
    expect(store.current("system_prompt")).toBe(original);
    expect(() => store.rollback("system_prompt")).toThrow(/no earlier version/);
  });

  it("keeps every version, and walks back through rollbacks and later edits", () => {
    const store = fresh();
    const id = "skill:task-craft";
    store.apply(id, "one", "p1", "r");
    store.apply(id, "two", "p2", "r");
    expect(store.rollback(id)).toEqual({ version: 4, restored: "one" });
    store.apply(id, "three", "p3", "r");
    expect(store.lineage(id).map((version) => version.text)).toEqual(["three", "one", ""]);
    expect(store.rollback(id).restored).toBe("one");
    expect(store.rollback(id).restored).toBe("");
    expect(store.get(id)?.versions.map((version) => version.text)).toEqual([
      "",
      "one",
      "two",
      "one",
      "three",
      "one",
      "",
    ]);
  });

  it("stops on a damaged file and leaves it as it is", () => {
    const root = mkdtempSync(join(tmpdir(), "artefacts-"));
    new ArtefactStore(root, DEFAULT_ARTEFACTS);
    const file = join(root, "artefacts.json");
    for (const damaged of ["{torn", "[]x", '{"system_prompt":{"versions":[]}}']) {
      writeFileSync(file, damaged);
      expect(() => new ArtefactStore(root, DEFAULT_ARTEFACTS)).toThrow(/Repair it/);
      expect(readFileSync(file, "utf8")).toBe(damaged);
    }
  });

  it("gives a candidate and a changed tool hint their own version name", () => {
    const store = fresh();
    store.apply("tool_hint:read_file", "read it whole", "p1", "r");
    expect(store.texts().version).toBe("prompt@1+skill@1+read_file@2");
    const candidate = withProposal(store.texts(), { id: "p2", artefactId: "tool_hint:write_file", nextText: "w" });
    expect(candidate).toMatchObject({ version: "prompt@1+skill@1+read_file@2+p2", toolHints: { write_file: "w" } });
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
