import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TrajectoryStore } from "./trajectory-store";
import type { RunRecord } from "./types";

function record(runId: string, overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    version: 1,
    runId,
    agentId: "agent-1",
    taskId: "task-1",
    taskText: "read the file",
    model: "m",
    route: "r",
    startedAt: "2026-12-27T00:00:00.000Z",
    endedAt: "2026-12-27T00:00:01.000Z",
    status: "success",
    outcome: { passed: true, reason: "fine" },
    finalAnswer: "done",
    steps: [{ index: 0, at: "2026-12-27T00:00:00.000Z", kind: "tool", tool: "read_file", ok: true }],
    ...overrides,
  };
}

describe("TrajectoryStore", () => {
  it("writes a run file and reads it back", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const store = new TrajectoryStore({ root });
    store.save(record("run-a"));
    expect(store.read("run-a")?.taskText).toBe("read the file");
    expect(store.count()).toBe(1);
  });

  it("filters by agent, status and task", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const store = new TrajectoryStore({ root });
    store.save(record("run-a"));
    store.save(record("run-b", { agentId: "agent-2", status: "failure", outcome: { passed: false, reason: "no" } }));
    expect(store.query({ agentId: "agent-2" }).map((run) => run.runId)).toEqual(["run-b"]);
    expect(store.query({ status: "failure" }).map((run) => run.runId)).toEqual(["run-b"]);
    expect(store.query({ taskId: "task-1" })).toHaveLength(2);
  });

  it("keeps the newest runs and deletes the rest", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const store = new TrajectoryStore({ root, retention: 2 });
    store.save(record("run-1", { startedAt: "2026-12-27T00:00:01.000Z" }));
    store.save(record("run-2", { startedAt: "2026-12-27T00:00:02.000Z" }));
    store.save(record("run-3", { startedAt: "2026-12-27T00:00:03.000Z" }));
    expect(store.count()).toBe(2);
    expect(readdirSync(join(root, "runs")).sort()).toEqual(["run-2.json", "run-3.json"]);
  });

  it("masks a credential before it reaches the disk", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const store = new TrajectoryStore({ root });
    store.save(record("run-a", { taskText: "use the key sk-abcdefghijklmnopqrstuvwxyz123456" }));
    const written = readFileSync(join(root, "runs", "run-a.json"), "utf8");
    expect(written).not.toContain("sk-abcdefghijklmnopqrstuvwxyz123456");
    expect(written).toContain("[redacted]");
  });

  it("masks a credential in the arguments of a tool call", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const args = { command: "curl -H 'Authorization: Bearer abcdefghijklmnop'", token: "short", path: "notes.md" };
    new TrajectoryStore({ root }).save(
      record("run-a", { steps: [{ index: 0, at: "", kind: "tool", tool: "shell", args }] }),
    );
    const text = readFileSync(join(root, "runs", "run-a.json"), "utf8");
    expect(text).not.toContain("abcdefghijklmnop");
    expect(text).not.toContain("short");
    expect(text).toContain("notes.md");
  });

  it("masks the key shapes that the app masks elsewhere", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const secrets = ["AKIAABCDEFGHIJKLMNOP", "pa55word", "MIIabcdef", "hunter2hunter2"];
    const args = { client_secret: secrets[3], url: `postgres://u:${secrets[1]}@h/db` };
    const resultText = `${secrets[0]}\n-----BEGIN PRIVATE KEY-----\n${secrets[2]}\n-----END PRIVATE KEY-----`;
    new TrajectoryStore({ root }).save(
      record("run-a", { steps: [{ index: 0, at: "", kind: "tool", tool: "shell", args, resultText }] }),
    );
    const text = readFileSync(join(root, "runs", "run-a.json"), "utf8");
    for (const secret of secrets) expect(text).not.toContain(secret);
  });

  it("forgets matching runs and their files", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const store = new TrajectoryStore({ root });
    store.save(record("run-a", { threadId: "t1" }));
    store.save(record("run-b", { threadId: "t2" }));
    expect(store.forget((run) => run.threadId === "t1")).toBe(1);
    expect(readdirSync(join(root, "runs"))).toEqual(["run-b.json"]);
    expect(store.summaries().map((run) => run.runId)).toEqual(["run-b"]);
  });

  it("tries again to delete a file that could not be deleted", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const store = new TrajectoryStore({ root });
    store.save(record("run-a", { threadId: "t1", messageIds: ["m1"] }));
    const file = join(root, "runs", "run-a.json");
    rmSync(file);
    mkdirSync(join(file, "held"), { recursive: true });
    expect(store.forget((run) => run.threadId === "t1")).toBe(1);
    expect(store.summaries()).toEqual([]);
    rmSync(file, { recursive: true });
    writeFileSync(file, "{}");
    store.save(record("run-b"));
    expect(readdirSync(join(root, "runs"))).toEqual(["run-b.json"]);
    expect(readFileSync(join(root, "index.jsonl"), "utf8")).not.toContain("run-a");
  });

  it("trims a very long tool result but keeps both ends", () => {
    const root = mkdtempSync(join(tmpdir(), "store-"));
    const store = new TrajectoryStore({ root });
    const long = `${"a".repeat(3_000)}END`;
    store.save(
      record("run-a", {
        steps: [
          { index: 0, at: "2026-12-27T00:00:00.000Z", kind: "tool", tool: "read_file", ok: true, resultText: long },
        ],
      }),
    );
    const stored = store.read("run-a")?.steps[0]?.resultText ?? "";
    expect(stored.length).toBeLessThan(long.length);
    expect(stored.endsWith("END")).toBe(true);
  });
});
