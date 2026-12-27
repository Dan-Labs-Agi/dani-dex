import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConversationMessage, ConversationTurnTrace } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { TrajectoryStore } from "./trajectory-store";
import { captureTurnTrace, configureHarnessCapture, harnessCaptureRoot } from "./turn-capture";

function message(author: ConversationMessage["author"], text: string): ConversationMessage {
  return {
    id: `m-${author}-${text.length}`,
    turnId: "turn-1",
    author,
    text,
    createdAt: "2026-12-27T00:00:00.000Z",
    status: "completed",
  };
}

const TRACE: ConversationTurnTrace = {
  startedAt: "2026-12-27T00:00:00.000Z",
  endedAt: "2026-12-27T00:00:05.000Z",
  result: "completed",
  steps: [
    {
      id: "s1",
      kind: "tool",
      activity: "reading",
      text: "notes.md contents",
      startedAt: "2026-12-27T00:00:01.000Z",
      endedAt: "2026-12-27T00:00:02.000Z",
    },
    {
      id: "s2",
      kind: "tool",
      activity: "editing",
      text: "permission denied",
      startedAt: "2026-12-27T00:00:03.000Z",
      endedAt: "2026-12-27T00:00:04.000Z",
      failed: true,
      error: "permission denied",
    },
  ],
};

describe("captureTurnTrace", () => {
  it("writes a run with the request, the steps and the answer", () => {
    const root = mkdtempSync(join(tmpdir(), "capture-"));
    configureHarnessCapture({ root, enabled: true });
    const runId = captureTurnTrace({
      agentId: "agent-1",
      turnId: "turn-1",
      status: "completed",
      model: "dani-free-auto",
      provider: "dani",
      toolOutcomes: new Map([
        ["s1", { tool: "read_file", result: "Groceries", shell: false }],
        ["s2", { tool: "write_file", result: null, shell: false }],
      ]),
      trace: TRACE,
      messages: [message("user", "add a line to notes.md"), message("assistant", "done")],
    });
    const run = new TrajectoryStore({ root }).read(runId ?? "");
    expect(run?.taskText).toBe("add a line to notes.md");
    expect(run?.finalAnswer).toBe("done");
    expect(run?.model).toBe("dani-free-auto");
    expect(run?.route).toBe("dani");
    expect(run?.startedAt).toBe(TRACE.startedAt);
    expect(run?.steps[0]?.resultText).toBe("Groceries");
    expect(run?.steps[0]?.durationMs).toBe(1_000);
    expect(run?.steps.map((step) => step.tool)).toEqual(["read_file", "write_file"]);
    expect(run?.status).toBe("failure");
  });

  it("writes nothing when capture is off", () => {
    const root = mkdtempSync(join(tmpdir(), "capture-"));
    configureHarnessCapture({ root, enabled: false });
    expect(
      captureTurnTrace({
        agentId: "a",
        turnId: "t",
        status: "completed",
        model: null,
        provider: null,
        toolOutcomes: new Map(),
        trace: TRACE,
        messages: [],
      }),
    ).toBeNull();
    configureHarnessCapture({ enabled: true });
  });

  it("never throws, even with an unreadable trace", () => {
    const root = mkdtempSync(join(tmpdir(), "capture-"));
    configureHarnessCapture({ root, enabled: true });
    const broken: ConversationTurnTrace = JSON.parse('{"startedAt":"x","endedAt":null,"steps":null}');
    expect(
      captureTurnTrace({
        agentId: "a",
        turnId: "t",
        status: "completed",
        model: null,
        provider: null,
        toolOutcomes: new Map(),
        trace: broken,
        messages: [],
      }),
    ).toBeNull();
    expect(harnessCaptureRoot()).toBe(root);
  });
});
