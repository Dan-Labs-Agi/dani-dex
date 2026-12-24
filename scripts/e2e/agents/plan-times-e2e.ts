import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  AGENT_PROVIDERS,
  type AgentEvent,
  type ConversationMessage,
  type ConversationPlanStep,
  defaultProviderModel,
} from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import { createMemo, createRoot, createSignal, flush } from "solid-js";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/plan-times-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-plan-times-"));
const home = join(root, "home");
const userData = join(root, "user-data");
const executable = join(root, "bin", "codex");
const stepsFile = join(root, "steps.json");

process.env.HOME = home;
process.env.CODEX_HOME = join(home, ".codex");
process.env.OPENBOT_CODEX_PATH = executable;
mkdirSync(home, { recursive: true });

interface Plan {
  explanation: string | null;
  steps: ConversationPlanStep[];
  stopped: boolean;
}
interface Row {
  id: string;
  turnId?: string;
  kind?: string;
  createdAt?: string;
  streaming?: boolean;
  plan?: Plan;
}
interface StepTime {
  status: string;
  startedAt?: number;
  endedAt?: number;
}
type Times = ReadonlyMap<string, StepTime>;
type Lines = Readonly<Record<string, { startedAt?: number; end?: string }>>;
type TurnEvent = Extract<AgentEvent, { type: "turn-started" | "turn-progress" | "turn-completed" }>;
interface PlanTimesModule {
  createPlanWatch: () => (messages: readonly Row[], at: number) => ReadonlyMap<string, Times>;
  notePlanSteps: (
    previous: Times | undefined,
    steps: readonly { text: string; status: string }[],
    moment: { at: number; sees: boolean },
  ) => Times;
  planStepKeys: (steps: readonly { text: string }[]) => string[];
  planStepMs: (time: StepTime | undefined, now: number) => number | undefined;
}

Object.assign(globalThis, { window: { document: {}, navigator: { userAgent: "" } } });
const rendererModule = (path: string) => import(resolve(import.meta.dirname, "../../../src/renderer/src", path));
const {
  planItems,
  planTitle,
  replacedPlanIds,
  toAgentMessages,
}: {
  planItems: (plan: Plan, streaming: boolean, stopped: boolean) => { label: string; state: string; stopped: boolean }[];
  planTitle: (plan: Plan, stopped: boolean) => string;
  replacedPlanIds: (messages: readonly Row[]) => ReadonlySet<string>;
  toAgentMessages: (messages: readonly ConversationMessage[], agentId: string) => Row[];
} = await rendererModule("app-message-projection.ts");
const { noteTurnEvent }: { noteTurnEvent: (lines: Lines, event: TurnEvent) => Lines } = await rendererModule(
  "features/conversation/turn-step-lines.ts",
);
const {
  createTurnSteps,
}: {
  createTurnSteps: (deps: {
    messages: () => readonly Row[];
    lines: () => Lines | undefined;
    activeTurnId: () => string | null;
  }) => { work: (turnId: string, moment: undefined) => { state: string; ms: number } };
} = await rendererModule("features/conversation/turn-steps.ts");
const planTimes: PlanTimesModule = await rendererModule("features/conversation/plan-times.ts");
const reloadedPlanTimes: PlanTimesModule = await rendererModule("features/conversation/plan-times.ts?reloaded");
Reflect.deleteProperty(globalThis, "window");

const { installFakeAgent } = await import("../../provider-fakes/host");
const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

const STEPS = ["Read the notes", "Compare the two lists", "Write the new list", "Check the names", "Tell the person"];
const FIRST_MS = 1_300;
const SECOND_MS = 2_600;
const LAST_MS = 300;
const planAt = (running: number) => ({
  plan: STEPS.map((step, index) => ({
    step,
    status: index + 1 < running ? "completed" : index + 1 === running ? "inProgress" : "pending",
  })),
});
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const say = (text: string, phase = "final_answer") => ({ say: text, startPhase: phase, phase });

interface CaseReport {
  early: (number | undefined)[];
  later: (number | undefined)[];
  kept: (number | undefined)[];
  totalMs: number;
  totalAfterReloadMs: number;
}
const report: { cases: Record<string, CaseReport | string>; passed: boolean; error?: string } = {
  cases: {},
  passed: false,
};
const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

await installFakeAgent(executable, "codex-stream", {
  FAKE_STEPS_FILE: stepsFile,
  FAKE_MODEL: defaultProviderModel("codex"),
});
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "codex",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "codex"),
});

function planOf(messages: readonly Row[]): { row: Row; plan: Plan } {
  const row = messages.findLast((message) => message.kind === "plan");
  assert.ok(row?.plan, "The chat has a plan.");
  return { row, plan: row.plan };
}

function openWindow(agentId: string) {
  return createRoot((dispose) => {
    const [messages, setMessages] = createSignal<readonly Row[]>([]);
    const [lines, setLines] = createSignal<Lines>({});
    const watch = planTimes.createPlanWatch();
    const times = createMemo(() => watch(messages(), Date.now()));
    const steps = createTurnSteps({ messages, lines, activeTurnId: () => null });
    return {
      dispose,
      messages,
      lines,
      steps,
      receive: (event: AgentEvent) => {
        if (event.type === "conversation" && event.snapshot.agentId === agentId)
          setMessages(toAgentMessages(event.snapshot.messages, agentId));
        else if (event.type === "turn-started" || event.type === "turn-progress" || event.type === "turn-completed")
          setLines((current) => noteTurnEvent(current, event));
        flush();
      },
      stepMs: (now: number) => {
        const { row, plan } = planOf(messages());
        const keys = planTimes.planStepKeys(plan.steps);
        return keys.map((key) => planTimes.planStepMs(times().get(row.id)?.get(key), now));
      },
    };
  });
}

async function until(done: () => boolean | Promise<boolean>, what: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}.`);
    await pause(20);
  }
}

const near = (value: number | undefined, expected: number) =>
  value !== undefined && value >= expected - 250 && value <= expected + 1_200;

async function stoppedAtStepThree(status: "interrupted" | "failed"): Promise<void> {
  writeFileSync(stepsFile, JSON.stringify([say("Ready.")]));
  const agent = await runCauseEffect(
    agents.createAgent({
      name: `Plan ${status}`,
      description: "Works with a plan.",
      avatarSeed: "plan",
      avatarHue: null,
      initialMessage: "Start.",
      provider: "codex",
    }),
  );
  const idle = () =>
    until(async () => {
      const { activeTurnId } = await runCauseEffect(agents.readConversation(agent.id));
      const { deliveries } = agents.listQueue(agent.id);
      return !activeTurnId && !deliveries.some(({ status }) => ["queued", "starting", "running"].includes(status));
    }, "the end of the turns");
  await idle();
  const window = openWindow(agent.id);
  agents.on("event", window.receive);
  try {
    writeFileSync(
      stepsFile,
      JSON.stringify([
        planAt(1),
        say("I read the notes first.", "commentary"),
        { ms: FIRST_MS },
        planAt(2),
        { ms: SECOND_MS },
        planAt(3),
        { ms: LAST_MS, status },
      ]),
    );
    await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: "Make the new list." }));
    const runs = (step: number) => {
      const plan = window.messages().findLast((message) => message.kind === "plan")?.plan;
      return plan?.steps[step - 1]?.status === "inProgress";
    };
    await until(() => runs(2), "step 2 runs");
    const whileItRuns = window.messages();
    const { row, plan } = planOf(whileItRuns);
    assert.equal(row.streaming, true);
    assert.equal(planTitle(plan, false), "Plan · 5 steps");
    assert.deepEqual(
      planItems(plan, true, false).map(({ state }) => state),
      ["done", "active", "pending", "pending", "pending"],
    );
    const early = window.stepMs(Date.now());
    await pause(1_100);
    const later = window.stepMs(Date.now());
    assert.ok(near(early[0], FIRST_MS), `Step 1 keeps its time: ${early[0]}.`);
    assert.equal(later[0], early[0], "The time of a done step stands still.");
    assert.ok((later[1] ?? 0) >= (early[1] ?? 0) + 1_000, "The time of the running step rises.");
    assert.deepEqual(later.slice(2), [undefined, undefined, undefined], "A step that waits has no time.");

    await idle();
    const stopped = planOf(window.messages());
    const turnId = stopped.row.turnId ?? "";
    assert.equal(stopped.plan.stopped, true);
    assert.equal(replacedPlanIds(window.messages()).has(stopped.row.id), false);
    assert.equal(planTitle(stopped.plan, true), "Plan · 5 steps · Stopped");
    assert.deepEqual(
      planItems(stopped.plan, false, true).map((item) => (item.stopped ? "stopped here" : item.state)),
      ["done", "done", "stopped here", "pending", "pending"],
    );
    const kept = window.stepMs(Date.now());
    assert.ok(near(kept[1], SECOND_MS), `Step 2 keeps its time: ${kept[1]}.`);
    assert.equal(kept[0], early[0]);
    const line = window.steps.work(turnId, undefined);
    assert.equal(line.state, status === "failed" ? "failed" : "stopped");
    assert.ok(near(line.ms, FIRST_MS + SECOND_MS + LAST_MS), `The line of the turn has the total time: ${line.ms}.`);

    const stored = toAgentMessages((await runCauseEffect(agents.readConversation(agent.id))).messages, agent.id);
    const afterReload = createRoot((dispose) => {
      const times = reloadedPlanTimes.createPlanWatch()(stored, Date.now()).get(stopped.row.id);
      const steps = createTurnSteps({ messages: () => stored, lines: () => ({}), activeTurnId: () => null });
      const total = steps.work(turnId, undefined);
      dispose();
      return { times, total };
    });
    assert.equal(afterReload.times, undefined, "After a reload no step has a time.");
    assert.deepEqual(
      planItems(planOf(stored).plan, false, true).map((item) => (item.stopped ? "stopped here" : item.state)),
      ["done", "done", "stopped here", "pending", "pending"],
    );
    assert.ok(
      near(afterReload.total.ms, FIRST_MS + SECOND_MS + LAST_MS),
      `Total after a reload: ${afterReload.total.ms}.`,
    );

    const watch = reloadedPlanTimes.createPlanWatch();
    const at = Date.now() + 60_000;
    const step = (running: number, now: number) => {
      const steps = plan.steps.map(
        (item, index): ConversationPlanStep => ({
          ...item,
          status: index + 1 < running ? "completed" : index + 1 === running ? "inProgress" : "pending",
        }),
      );
      const times = watch([{ ...row, plan: { ...plan, steps } }], now).get(row.id);
      return reloadedPlanTimes.planStepKeys(steps).map((key) => reloadedPlanTimes.planStepMs(times?.get(key), now));
    };
    assert.equal(step(2, at)[1], undefined, "A chat that opens in the middle of a step does not guess its start.");
    const next = step(3, at + 10_000);
    assert.equal(next[1], undefined, "A step with an unknown start keeps no time.");
    assert.equal(next[2], 0, "The next step starts now.");
    watch([], at + 12_000);
    assert.equal(step(3, at + 13_000)[2], 3_000, "A running step keeps its time while another chat is open.");
    watch([], at + 14_000);
    step(3, at + 20_000);
    const caughtUp = step(4, at + 20_500);
    assert.deepEqual(caughtUp.slice(2, 4), [undefined, undefined], "A change that comes with the reload is not timed.");
    assert.equal(step(5, at + 30_000)[4], 0);

    writeFileSync(stepsFile, JSON.stringify([say("I go on with step 3.")]));
    await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: `Continue with step 3: ${STEPS[2]}` }));
    await idle();
    assert.equal(
      replacedPlanIds(window.messages()).has(stopped.row.id),
      true,
      "After the next turn the old plan does not offer to go on.",
    );
    report.cases[status] = { early, later, kept, totalMs: line.ms, totalAfterReloadMs: afterReload.total.ms };
  } finally {
    agents.off("event", window.receive);
    window.dispose();
  }
}

function changedPlans(): void {
  const { notePlanSteps, planStepKeys, planStepMs } = planTimes;
  const note = (previous: Times | undefined, at: number, ...steps: [string, string][]) =>
    notePlanSteps(
      previous,
      steps.map(([text, status]) => ({ text, status })),
      { at, sees: true },
    );
  const ms = (times: Times, text: string, now: number, copy = 1) => planStepMs(times.get(`${copy}:${text}`), now);
  assert.deepEqual(planStepKeys([{ text: "A" }, { text: "A" }]), ["1:A", "2:A"]);

  const first = note(undefined, 0, ["A", "inProgress"], ["B", "pending"]);
  const moved = note(first, 4_000, ["New", "pending"], ["A", "completed"], ["B", "inProgress"]);
  assert.equal(ms(moved, "A", 9_000), 4_000, "A step keeps its time when the agent puts a step before it.");
  assert.equal(ms(moved, "B", 9_000), 5_000);
  const renamed = note(moved, 9_000, ["New", "pending"], ["A", "completed"], ["B, in full", "inProgress"]);
  assert.equal(ms(renamed, "B, in full", 12_000), undefined, "New words for the running step do not start a new time.");
  const jumped = note(first, 4_000, ["A", "completed"], ["B", "completed"]);
  assert.equal(ms(jumped, "B", 9_000), undefined, "A step that was never seen at work has no time.");
  const twice = note(
    note(undefined, 0, ["A", "inProgress"], ["A", "pending"]),
    2_000,
    ["A", "completed"],
    ["A", "inProgress"],
  );
  assert.deepEqual(
    [ms(twice, "A", 5_000), ms(twice, "A", 5_000, 2)],
    [2_000, 3_000],
    "Two equal steps have two times.",
  );
  report.cases["changed plans"] = "passed";
}

try {
  changedPlans();
  await runCauseEffect(agents.initialize());
  await stoppedAtStepThree("interrupted");
  await stoppedAtStepThree("failed");
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
