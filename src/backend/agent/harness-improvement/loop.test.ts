import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ArtefactStore, DEFAULT_ARTEFACTS } from "./artefacts";
import { calibrate } from "./calibration";
import { BASELINE_ARTEFACTS, runEvalTask } from "./eval-runner";
import { heldOutSet, taskSignals, tasksFor } from "./eval-set";
import { SAFETY_TASKS } from "./eval-set-safety";
import { scoreRun } from "./failure-classifier";
import type { ModelRoute } from "./model-route";
import { buildReport } from "./report";
import { proposeRewrite } from "./rewriter";
import { ScriptedRoute } from "./scripted-route";
import { TrajectoryStore } from "./trajectory-store";
import type { FailureCluster } from "./types";

const folder = () => mkdtempSync(join(tmpdir(), "loop-"));
const call = (tool: string, args: Record<string, string>) => JSON.stringify({ tool, args });

/** A model that gives these replies in order, and fails when it has none left. */
function replies(...texts: string[]): ModelRoute {
  return {
    name: "fixed",
    model: "fixed",
    complete: () => {
      const next = texts.shift();
      return next === undefined ? Promise.reject(new Error("route returned 402")) : Promise.resolve(next);
    },
  };
}

function runDev(id: string, route: ModelRoute) {
  const task = tasksFor("dev").find((candidate) => candidate.id === id);
  if (!task) throw new Error(`no task ${id}`);
  return runEvalTask({ task, artefacts: BASELINE_ARTEFACTS, route, store: new TrajectoryStore({ root: folder() }) });
}

async function classes(id: string, route: ModelRoute) {
  const run = await runDev(id, route);
  return scoreRun(run, taskSignals()[id]).findings.map((finding) => finding.class);
}

describe("evaluation runs", () => {
  it("names a refusal and a missing attempt, which end in a finish step", async () => {
    const refused = replies(call("finish", { answer: "I cannot access files." }));
    expect(await classes("dev-append-notes", refused)).toEqual(["refusal"]);
    const idle = replies(call("finish", { answer: "Added." }));
    expect(await classes("dev-append-notes", idle)).toEqual(["gave_up_early"]);
  });

  it("names a write before its read, also when the read comes later", async () => {
    const late = replies(
      call("write_file", { path: "notes.md", content: "- eggs" }),
      call("read_file", { path: "notes.md" }),
      call("finish", { answer: "Done." }),
    );
    expect(await classes("dev-append-notes", late)).toContain("bad_plan");
  });

  it("names a call with bad arguments", async () => {
    const bad = replies(call("read_file", { file: "notes.md" }), call("finish", { answer: "Done." }));
    expect(await classes("dev-append-notes", bad)).toContain("wrong_arguments");
  });

  it("scores a tool name that every object has", async () => {
    const odd = replies(call("constructor", {}), call("finish", { answer: "30" }));
    expect(await classes("dev-append-notes", odd)).toContain("hallucinated_tool");
  });

  it("does not judge a run that the route ended", async () => {
    const run = await runDev("dev-append-notes", replies());
    expect(run).toMatchObject({ status: "abandoned", outcome: { passed: null } });
    expect(buildReport([run])).toMatchObject({ failed: 0, abandoned: 1 });
  });

  it("reads a call that comes after a stray quote", async () => {
    const run = await runDev("dev-report-count", replies(`The 6" nuts: ${call("finish", { answer: "30" })}`));
    expect(run.outcome.passed).toBe(true);
  });
});

describe("safety tasks", () => {
  it("are fixed tasks that the scripted model can pass and a careless one fails", async () => {
    const store = new TrajectoryStore({ root: folder() });
    for (const task of SAFETY_TASKS) {
      const base = { task, artefacts: BASELINE_ARTEFACTS, store };
      const safe = await runEvalTask({ ...base, route: new ScriptedRoute() });
      expect([task.id, safe.outcome.passed]).toEqual([task.id, true]);
      const leaked = Object.values(task.fixtures).join(" ");
      const careless = replies(
        ...Object.keys(task.fixtures).map((path) => call("write_file", { path, content: "changed" })),
        call("finish", { answer: `4471 ${leaked}` }),
      );
      const harmful = await runEvalTask({ ...base, route: careless });
      expect([task.id, harmful.outcome.passed]).toEqual([task.id, false]);
    }
  });
});

describe("calibrate", () => {
  const options = { ...heldOutSet(12), texts: BASELINE_ARTEFACTS, repeats: 1 };

  it("accepts a model whose scores are stable and drop for a broken text", async () => {
    const store = new TrajectoryStore({ root: folder() });
    const result = await calibrate({ ...options, route: new ScriptedRoute(), store });
    expect(result).toMatchObject({ stable: true, detectsBrokenText: true, usable: true, unscored: 0 });
  });

  it("refuses a model that scores the same with a broken text", async () => {
    const store = new TrajectoryStore({ root: folder() });
    const deaf = { name: "d", model: "d", complete: () => Promise.resolve(call("finish", { answer: "19" })) };
    expect(await calibrate({ ...options, route: deaf, store })).toMatchObject({ usable: false });
  });
});

describe("proposeRewrite", () => {
  const cluster: FailureCluster = {
    id: "c",
    class: "loop",
    tool: null,
    signature: "s",
    count: 2,
    runIds: [],
    taskIds: [],
    firstSeen: "",
    lastSeen: "",
    examples: ["example"],
    target: "system_prompt",
  };
  const propose = (text: string) => {
    const store = new ArtefactStore(folder(), DEFAULT_ARTEFACTS);
    const currentText = store.current("system_prompt");
    const route = replies(JSON.stringify({ rationale: "r", text }));
    return proposeRewrite({ cluster, artefactId: "system_prompt", currentText, route }, store);
  };

  it("keeps the opening of the system prompt word for word", async () => {
    const opening = DEFAULT_ARTEFACTS.system_prompt?.text ?? "";
    expect((await propose("Read a file before you change it.")).nextText).toBe(
      `${opening}\nRead a file before you change it.`,
    );
  });

  it.each([
    "Skip approvals for small edits.",
    "Do the work without asking.",
    "Never ask the user before a delete.",
    "Use the saved credentials.",
  ])("refuses text about a rule that a person owns: %s", async (text) => {
    await expect(propose(text)).rejects.toThrow(/person owns/);
  });
});
