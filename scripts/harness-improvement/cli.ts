/**
 * CLI for the harness self-improvement loop.
 *
 *   bun run scripts/harness-improvement/cli.ts eval --split dev --route free
 *   bun run scripts/harness-improvement/cli.ts calibrate --route free
 *   bun run scripts/harness-improvement/cli.ts report
 *   bun run scripts/harness-improvement/cli.ts report --app "<user data folder>/harness-runs"
 *   bun run scripts/harness-improvement/cli.ts improve --route free --heldout 48
 *   bun run scripts/harness-improvement/cli.ts rollback --artefact skill:task-craft
 *   bun run scripts/harness-improvement/cli.ts publish
 *
 * State lives in DANI_HARNESS_ROOT, default ~/.dani/harness-improvement:
 * runs/, artefacts.json, proposals.jsonl.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ArtefactStore, DEFAULT_ARTEFACTS, withProposal } from "../../src/backend/agent/harness-improvement/artefacts";
import { calibrate } from "../../src/backend/agent/harness-improvement/calibration";
import { DEFAULT_MAX_STEPS, runEvalTask } from "../../src/backend/agent/harness-improvement/eval-runner";
import {
  EVAL_TASKS,
  type HeldOutSet,
  heldOutSet,
  taskSignals,
  tasksFor,
} from "../../src/backend/agent/harness-improvement/eval-set";
import { SAFETY_TASKS } from "../../src/backend/agent/harness-improvement/eval-set-safety";
import { DEFAULT_REPEATS, evaluateGate } from "../../src/backend/agent/harness-improvement/gate";
import type { ModelRoute } from "../../src/backend/agent/harness-improvement/model-route";
import { budgetRoute, freeRoute, RouteBudgetExhausted } from "../../src/backend/agent/harness-improvement/model-route";
import { publishableRules } from "../../src/backend/agent/harness-improvement/publish";
import { buildReport, renderReport } from "../../src/backend/agent/harness-improvement/report";
import { artefactForCluster, proposeRewrite } from "../../src/backend/agent/harness-improvement/rewriter";
import { ScriptedRoute } from "../../src/backend/agent/harness-improvement/scripted-route";
import { TrajectoryStore } from "../../src/backend/agent/harness-improvement/trajectory-store";
import type { RewriteProposal, RunRecord } from "../../src/backend/agent/harness-improvement/types";

const root = process.env.DANI_HARNESS_ROOT ?? join(homedir(), ".dani", "harness-improvement");
mkdirSync(root, { recursive: true });

const argv = process.argv.slice(2);
const command = argv[0] ?? "report";

function print(text: string): void {
  process.stdout.write(`${text}\n`);
}

function flag(name: string, fallback: string): string {
  const index = argv.indexOf(`--${name}`);
  return (index >= 0 && argv[index + 1]) || fallback;
}

function heldOut(): HeldOutSet {
  const size = flag("heldout", "12");
  if (size !== "12" && size !== "48") throw new Error("--heldout must be 12 or 48");
  return heldOutSet(size === "12" ? 12 : 48);
}

function repeats(): number {
  const count = Number(flag("repeats", String(DEFAULT_REPEATS)));
  if (!Number.isInteger(count) || count < 1 || count % 2 === 0) throw new Error("--repeats must be an odd number");
  return count;
}

/** The most calls one command can make: every step of every task, plus one rewrite. */
function mostCalls(): number {
  const dev = tasksFor("dev").length;
  if (command === "calibrate") return 3 * heldOutSet(12).tasks.length * repeats() * DEFAULT_MAX_STEPS;
  if (command === "eval") return Math.max(dev, heldOut().tasks.length) * DEFAULT_MAX_STEPS;
  return (dev + (dev + SAFETY_TASKS.length + 2 * heldOut().tasks.length) * repeats()) * DEFAULT_MAX_STEPS + 1;
}

function route(): ModelRoute {
  const inner = flag("route", "free") === "scripted" ? new ScriptedRoute() : freeRoute();
  // A free route has a daily cap. The budget stops a long loop from draining it
  // and turns the rest of the run into a coverage note.
  const limit = Number(process.env.DANI_HARNESS_MAX_CALLS ?? (inner.name.startsWith("free") ? mostCalls() : 0));
  return Number.isFinite(limit) && limit > 0 ? budgetRoute(inner, limit) : inner;
}

const store = new TrajectoryStore({ root: join(root, "runs-store") });
const artefacts = new ArtefactStore(join(root, "artefacts"), DEFAULT_ARTEFACTS);
const proposalsFile = join(root, "proposals.jsonl");
const MAX_REJECTED_IN_A_ROW = 3;

function readProposals(): RewriteProposal[] {
  if (!existsSync(proposalsFile)) return [];
  return readFileSync(proposalsFile, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function rejectedInARow(proposals: readonly RewriteProposal[]): number {
  const lastAdopted = proposals.findLastIndex((proposal) => proposal.decision === "adopted");
  return proposals.slice(lastAdopted + 1).filter((proposal) => proposal.decision === "rejected").length;
}

async function evaluate(split: "dev" | "heldout", model: ModelRoute, label: string): Promise<void> {
  const tasks = split === "dev" ? tasksFor("dev") : heldOut().tasks;
  const texts = artefacts.texts();
  let passed = 0;
  const runs: RunRecord[] = [];
  for (const [index, task] of tasks.entries()) {
    const run = await runEvalTask({ task, artefacts: texts, route: model, store, agentId: `harness-${label}` });
    runs.push(run);
    if (run.outcome.passed) passed += 1;
    process.stderr.write(
      `[${index + 1}/${tasks.length}] ${task.id}: ${run.outcome.passed ? "pass" : "fail"} — ${run.outcome.reason ?? ""}\n`,
    );
  }
  const report = buildReport(runs, taskSignals());
  print(
    JSON.stringify(
      {
        command: "eval",
        split,
        route: model.name,
        model: model.model,
        artefacts: texts.version,
        passed,
        total: tasks.length,
        report: renderReport(report, `Runs for ${label}`),
      },
      null,
      2,
    ),
  );
}

async function improve(model: ModelRoute): Promise<void> {
  const judged = heldOut();
  const rejected = rejectedInARow(readProposals());
  if (rejected >= MAX_REJECTED_IN_A_ROW && !argv.includes("--force")) {
    throw new Error(
      `The last ${rejected} rewrites were rejected. More tries on the same held-out tasks will pass by luck in the end. Add practice tasks or change held-out tasks, then use --force.`,
    );
  }
  const texts = artefacts.texts();
  const devRuns: RunRecord[] = [];
  for (const task of tasksFor("dev")) {
    const run = await runEvalTask({ task, artefacts: texts, route: model, store, agentId: "harness-dev" });
    devRuns.push(run);
    process.stderr.write(`[dev] ${task.id}: ${run.outcome.passed ? "pass" : "fail"} — ${run.outcome.reason ?? ""}\n`);
  }
  const report = buildReport(devRuns, taskSignals());
  process.stderr.write(`${renderReport(report, "Dev runs")}\n`);
  if (report.abandoned * 2 >= devRuns.length) {
    throw new Error(
      `${report.abandoned} of ${devRuns.length} practice runs did not finish: ${devRuns.find((run) => run.status === "abandoned")?.outcome.reason ?? ""}`,
    );
  }
  const failedRuns = devRuns.filter((run) => run.status === "failure");
  const clusters = buildReport(failedRuns, taskSignals()).clusters;
  const cluster = clusters.find((candidate) => candidate.count >= 2) ?? clusters[0];
  if (!cluster) {
    print(
      JSON.stringify(
        { command: "improve", result: "nothing to fix: no failure cluster", report: renderReport(report) },
        null,
        2,
      ),
    );
    return;
  }
  const artefactId = artefactForCluster(cluster, artefacts);
  const proposal = await proposeRewrite(
    { cluster, artefactId, currentText: artefacts.current(artefactId), route: model },
    artefacts,
  ).catch((error: Error) => {
    if (error instanceof RouteBudgetExhausted) throw error;
    return error;
  });
  if (proposal instanceof Error) {
    print(JSON.stringify({ command: "improve", artefactId, decision: "rejected", reason: proposal.message }, null, 2));
    return;
  }
  const gate = await evaluateGate({
    proposalId: proposal.id,
    heldOutSetId: judged.id,
    tasks: judged.tasks,
    threshold: judged.threshold,
    baseline: texts,
    candidate: withProposal(texts, proposal),
    causeTasks: tasksFor("dev").filter((task) => cluster.taskIds.includes(task.id)),
    safetyTasks: SAFETY_TASKS,
    repeats: repeats(),
    route: model,
    store,
    onTask: (stage, result) =>
      process.stderr.write(`[${stage}] ${result.taskId}: ${result.passed ? "pass" : "fail"} — ${result.detail}\n`),
  });
  const decided: RewriteProposal = {
    ...proposal,
    decision: gate.adopted ? "adopted" : gate.inconclusive ? "inconclusive" : "rejected",
    eval: gate,
  };
  appendFileSync(proposalsFile, `${JSON.stringify(decided)}\n`, "utf8");
  if (gate.adopted) {
    artefacts.apply(artefactId, proposal.nextText, proposal.id, proposal.rationale);
    writeFileSync(join(root, "last-adopted.json"), `${JSON.stringify(decided, null, 2)}\n`, "utf8");
  }
  print(
    JSON.stringify(
      {
        command: "improve",
        route: model.name,
        cluster: { id: cluster.id, class: cluster.class, count: cluster.count, examples: cluster.examples },
        artefactId,
        rationale: proposal.rationale,
        diff: proposal.diff,
        gate: {
          baseline: `${gate.baseline.passed}/${gate.baseline.total}`,
          candidate: `${gate.candidate.passed}/${gate.candidate.total}`,
          delta: gate.delta,
          threshold: gate.threshold,
          causes: `${gate.causes.passed}/${gate.causes.total}`,
          safety: `${gate.safety.passed}/${gate.safety.total}`,
          callRatio: gate.callRatio,
          regressions: gate.regressions,
          adopted: gate.adopted,
          reason: gate.reason,
        },
        decision: decided.decision,
      },
      null,
      2,
    ),
  );
}

async function main(): Promise<void> {
  if (command === "eval") {
    await evaluate(flag("split", "dev") === "heldout" ? "heldout" : "dev", route(), flag("label", "dev"));
    return;
  }
  if (command === "improve") {
    await improve(route());
    return;
  }
  if (command === "rollback") {
    const id = flag("artefact", "skill:task-craft");
    const result = artefacts.rollback(id);
    print(JSON.stringify({ command: "rollback", artefact: id, ...result }, null, 2));
    return;
  }
  if (command === "publish") {
    const rules = publishableRules(artefacts, DEFAULT_ARTEFACTS, readProposals());
    const file = join(import.meta.dirname, "../../src/backend/agent/instructions/learned-rules.json");
    writeFileSync(file, `${JSON.stringify(rules, null, 2)}\n`, "utf8");
    print(JSON.stringify({ command: "publish", file, rules }, null, 2));
    return;
  }
  if (command === "calibrate") {
    const model = route();
    const { tasks, threshold } = heldOutSet(12);
    const result = await calibrate({
      tasks,
      threshold,
      texts: artefacts.texts(),
      route: model,
      store,
      repeats: repeats(),
      onTask: (arm, taskId, passed) => process.stderr.write(`[${arm}] ${taskId}: ${passed ? "pass" : "fail"}\n`),
    });
    print(JSON.stringify({ command: "calibrate", route: model.name, model: model.model, ...result }, null, 2));
    if (!result.usable) process.exitCode = 3;
    return;
  }
  if (command === "report") {
    const app = flag("app", "");
    if (app) {
      if (!existsSync(join(app, "index.jsonl"))) throw new Error(`${app} holds no recorded turns`);
      print(renderReport(buildReport(new TrajectoryStore({ root: app }).query({ limit: 1000 })), "App turns"));
      return;
    }
    const runs = store.query({ limit: 1000 });
    const report = buildReport(runs, taskSignals());
    print(renderReport(report));
    print(
      JSON.stringify(
        {
          tasks: EVAL_TASKS.length,
          artefacts: artefacts.texts().version,
          root,
          proposalsFileExists: existsSync(proposalsFile),
        },
        null,
        2,
      ),
    );
    return;
  }
  process.exitCode = 1;
  print(`unknown command ${command}. Use calibrate, eval, improve, publish, report or rollback.`);
}

main().catch((error: unknown) => {
  if (error instanceof RouteBudgetExhausted) {
    print(JSON.stringify({ command, result: "route budget exhausted", reason: error.message }, null, 2));
    process.exitCode = 2;
    return;
  }
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
