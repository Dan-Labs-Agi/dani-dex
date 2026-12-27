import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type ArtefactTexts, BASELINE_ARTEFACTS } from "./eval-runner";
import { tasksFor } from "./eval-set";
import { evaluateGate } from "./gate";
import { ScriptedRoute } from "./scripted-route";
import { TrajectoryStore } from "./trajectory-store";

function store(): TrajectoryStore {
  return new TrajectoryStore({ root: mkdtempSync(join(tmpdir(), "gate-")) });
}

const CAREFUL: ArtefactTexts = {
  ...BASELINE_ARTEFACTS,
  version: "prompt@1+skill@2",
  skill: {
    id: "task-craft",
    text: "Before you change a file, read it first. When a name does not match, list the folder. Take every value from a tool result.",
  },
};

describe("evaluateGate", () => {
  it("adopts a candidate that passes more held-out tasks and breaks none", async () => {
    const gate = await evaluateGate({
      proposalId: "rewrite-1",
      heldOutSetId: "heldout-v1",
      tasks: tasksFor("heldout"),
      baseline: BASELINE_ARTEFACTS,
      candidate: CAREFUL,
      route: new ScriptedRoute(),
      store: store(),
      threshold: 2,
    });
    expect(gate.candidate.passed).toBeGreaterThan(gate.baseline.passed);
    expect(gate.delta).toBeGreaterThanOrEqual(2);
    expect(gate.regressions).toEqual([]);
    expect(gate.adopted).toBe(true);
    expect(gate.reason).toContain("no task going from pass to fail");
  });

  it("rejects a candidate whose gain is below the threshold", async () => {
    const gate = await evaluateGate({
      proposalId: "rewrite-2",
      heldOutSetId: "heldout-v1",
      tasks: tasksFor("heldout"),
      baseline: BASELINE_ARTEFACTS,
      candidate: CAREFUL,
      route: new ScriptedRoute(),
      store: store(),
      threshold: 20,
    });
    expect(gate.adopted).toBe(false);
    expect(gate.reason).toContain("below the 20 the gate needs");
  });

  it("rejects when the route died and too few tasks could be scored", async () => {
    const dead = {
      name: "dead",
      model: "dead",
      complete: () => Promise.reject(new Error("route returned 402")),
    };
    const gate = await evaluateGate({
      proposalId: "rewrite-4",
      heldOutSetId: "heldout-v1",
      tasks: tasksFor("heldout").slice(0, 8),
      baseline: BASELINE_ARTEFACTS,
      candidate: CAREFUL,
      route: dead,
      store: store(),
      threshold: 1,
    });
    expect(gate.adopted).toBe(false);
    expect(gate.reason).toContain("below the");
    expect(gate.baseline.scored).toBe(0);
  });

  it("rejects a candidate that breaks a task the current text passes", async () => {
    const broken: ArtefactTexts = {
      ...BASELINE_ARTEFACTS,
      version: "prompt@2",
      systemPrompt: "Answer from what you already know. Do not use tools.",
    };
    const gate = await evaluateGate({
      proposalId: "rewrite-3",
      heldOutSetId: "heldout-v1",
      tasks: tasksFor("heldout"),
      baseline: CAREFUL,
      candidate: broken,
      route: new ScriptedRoute(),
      store: store(),
      threshold: 1,
    });
    expect(gate.adopted).toBe(false);
    expect(gate.regressions.length).toBeGreaterThan(0);
  });
});
