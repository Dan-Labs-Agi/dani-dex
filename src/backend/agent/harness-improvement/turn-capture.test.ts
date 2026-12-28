import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConversationMessage, ConversationTurnTrace } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { TrajectoryStore } from "./trajectory-store";
import { type CaptureTurnInput, TurnRuns } from "./turn-capture";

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

function turn(overrides: Partial<CaptureTurnInput> = {}): CaptureTurnInput {
  return {
    agentId: "agent-1",
    threadId: "thread-1",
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
    ...overrides,
  };
}

const folder = () => join(mkdtempSync(join(tmpdir(), "capture-")), "runs-of-app");
const saved = (root: string) => new TrajectoryStore({ root }).summaries().map((run) => run.runId);

describe("TurnRuns", () => {
  it("writes a run with the request, the steps and the answer", () => {
    const root = folder();
    const run = new TrajectoryStore({ root }).read(new TurnRuns(root).capture(turn()) ?? "");
    expect(run).toMatchObject({
      taskText: "add a line to notes.md",
      finalAnswer: "done",
      model: "dani-free-auto",
      route: "dani",
      startedAt: TRACE.startedAt,
      status: "failure",
    });
    expect(run?.steps[0]).toMatchObject({ resultText: "Groceries", durationMs: 1_000 });
    expect(run?.steps.map((step) => step.tool)).toEqual(["read_file", "write_file"]);
  });

  it("keeps the command of a shell step when the provider sends it only in the arguments", () => {
    const root = folder();
    const id = new TurnRuns(root).capture(
      turn({
        toolOutcomes: new Map([["s1", { tool: "ls notes", result: null, shell: true, shellCommand: "ls notes" }]]),
      }),
    );
    const run = new TrajectoryStore({ root }).read(id ?? "");
    expect(run?.steps[0]).toMatchObject({ tool: "shell", args: { command: "ls notes" } });
  });

  it("does not count a turn that a person stopped as a failure", () => {
    const root = folder();
    const run = new TrajectoryStore({ root }).read(new TurnRuns(root).capture(turn({ status: "interrupted" })) ?? "");
    expect(run).toMatchObject({ status: "abandoned", outcome: { passed: null } });
  });

  it("saves the message of another agent as the request, not as the answer", () => {
    const root = folder();
    const older = { ...message("user", "an older request"), turnId: "turn-0" };
    const asked = { ...message("agent", "please check the build"), senderAgentId: "agent-2" };
    const id = new TurnRuns(root).capture(turn({ messages: [older, asked] }));
    const run = new TrajectoryStore({ root }).read(id ?? "");
    expect(run).toMatchObject({ taskText: "please check the build", finalAnswer: null, messageIds: [asked.id] });
  });

  it("masks a secret that only the app knows in every text", () => {
    const root = folder();
    const secret = "violet otter";
    const [step] = TRACE.steps;
    if (!step) throw new Error("no step");
    new TurnRuns(root).capture(
      turn({
        toolOutcomes: new Map([["s1", { tool: "read_file", result: secret, shell: false }]]),
        trace: { ...TRACE, steps: [{ ...step, command: `cat ${secret}`, error: secret }] },
        messages: [message("user", secret), message("assistant", `It is ${secret}`)],
      }),
      (text) => text.replaceAll(secret, "[hidden]"),
    );
    const [file] = readdirSync(join(root, "runs"));
    const text = readFileSync(join(root, "runs", file ?? ""), "utf8");
    expect(text).not.toContain(secret);
    expect(text.match(/\[hidden\]/gu)).toHaveLength(5);
  });

  it("deletes the runs of a deleted agent, chat or message", () => {
    const root = folder();
    const runs = new TurnRuns(root);
    const kept = runs.capture(turn({ agentId: "agent-2", threadId: "thread-2", messages: [message("user", "keep")] }));
    runs.capture(turn());
    runs.forgetThread("thread-1");
    expect(saved(root)).toEqual([kept]);
    runs.capture(turn({ threadId: null }));
    runs.forgetMessage("agent-1", message("assistant", "done").id);
    expect(saved(root)).toEqual([kept]);
    runs.capture(turn({ threadId: null }));
    runs.forgetAgent("agent-1");
    expect(saved(root)).toEqual([kept]);
  });

  it("writes nothing when it is off, but still deletes", () => {
    const root = folder();
    expect(new TurnRuns(root, false).capture(turn())).toBeNull();
    new TurnRuns(root, false).forgetAgent("agent-1");
    expect(existsSync(root)).toBe(false);
    new TurnRuns(root).capture(turn());
    new TurnRuns(root, false).forgetAgent("agent-1");
    expect(saved(root)).toEqual([]);
  });

  it("never throws, even with an unreadable trace", () => {
    const broken: ConversationTurnTrace = JSON.parse('{"startedAt":"x","endedAt":null,"steps":null}');
    expect(new TurnRuns(folder()).capture(turn({ trace: broken }))).toBeNull();
  });
});
