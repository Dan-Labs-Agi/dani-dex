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
  type ConversationTurnTrace,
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
process.env.DANI_DEX_CODEX_PATH = executable;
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
  trace?: ConversationTurnTrace;
}
interface StepTime {
  status: string;
  startedAt?: number;
  endedAt?: number;
}
type Times = ReadonlyMap<string, StepTime>;
type TurnEnd = "done" | "failed" | "stopped" | "ended";
type Lines = Readonly<Record<string, { startedAt?: number; end?: TurnEnd }>>;
type TurnEvent = Extract<AgentEvent, { type: "turn-started" | "turn-progress" | "turn-completed" }>;
interface PlanTimesModule {
  createPlanWatch: () => (messages: readonly Row[], at: number) => ReadonlyMap<string, Times>;
  planRun: (
    plan: Plan,
    turn: { streaming: boolean; waiting: boolean; replaced: boolean; end: TurnEnd | undefined },
  ) => string;
  planContinue: (chat: { channel: boolean; turnRuns: boolean; canSend: boolean; sent: boolean }) => string;
  planStepKeys: (steps: readonly { text: string }[]) => string[];
  planStepMs: (time: StepTime | undefined, now: number) => number | undefined;
}

Object.assign(globalThis, { window: { document: {}, navigator: { userAgent: "" } } });
const rendererModule = (path: string) => import(resolve(import.meta.dirname, "../../../src/renderer/src", path));
const {
  planContinueMessage,
  planItems,
  planTitle,
  replacedPlanIds,
  toAgentMessages,
}: {
  planContinueMessage: (plan: Plan, step: number) => string | undefined;
  planItems: (plan: Plan, streaming: boolean, stopped: boolean) => { label: string; state: string; stopped: boolean }[];
  planTitle: (plan: Plan, stopped: boolean) => string;
  replacedPlanIds: (messages: readonly Row[]) => ReadonlySet<string>;
  toAgentMessages: (messages: readonly ConversationMessage[], agentId: string) => Row[];
} = await rendererModule("app-message-projection.ts");
const { noteTurnEvent }: { noteTurnEvent: (lines: Lines, event: TurnEvent, at: number) => Lines } =
  await rendererModule("features/conversation/turn-step-lines.ts");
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
const FIRST_MS = 4_000;
const SECOND_MS = 7_000;
const LAST_MS = 2_000;
const planAt = (running: number) => ({
  plan: STEPS.map((step, index) => ({
    step,
    status: index + 1 < running ? "completed" : index + 1 === running ? "inProgress" : "pending",
  })),
});
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const say = (text: string, phase = "final_answer") => ({ say: text, startPhase: phase, phase });

interface CaseReport {
  whileStep2Runs: (number | undefined)[];
  aSecondLater: (number | undefined)[];
  afterTheStop: (number | undefined)[];
  totalMs: number;
  totalAfterReloadMs: number;
  nextMessage: string;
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

const planCreatedAt = (messages: readonly Row[]) =>
  Date.parse(messages.findLast(({ kind }) => kind === "plan")?.createdAt ?? "");

function runOf(messages: readonly Row[], lines: Lines): string {
  const { row, plan } = planOf(messages);
  return planTimes.planRun(plan, {
    streaming: row.streaming === true,
    waiting: false,
    replaced: replacedPlanIds(messages).has(row.id),
    end: lines[row.turnId ?? ""]?.end,
  });
}

const marksOf = ({ row, plan }: { row: Row; plan: Plan }, run: string) =>
  planItems(plan, row.streaming === true, run === "stopped").map((item) =>
    item.stopped ? "stopped here" : item.state,
  );

function openWindow(agentId: string) {
  return createRoot((dispose) => {
    const [messages, setMessages] = createSignal<readonly Row[]>([]);
    const [lines, setLines] = createSignal<Lines>({});
    let passed = 0;
    const now = () => planCreatedAt(messages()) + passed;
    const watch = planTimes.createPlanWatch();
    const times = createMemo(() => watch(messages(), now()));
    const steps = createTurnSteps({ messages, lines, activeTurnId: () => null });
    return {
      dispose,
      messages,
      steps,
      pass: (ms: number) => {
        passed += ms;
      },
      receive: (event: AgentEvent) => {
        if (event.type === "conversation" && event.snapshot.agentId === agentId)
          setMessages(toAgentMessages(event.snapshot.messages, agentId));
        else if (event.type === "turn-started" || event.type === "turn-progress" || event.type === "turn-completed")
          setLines((current) => noteTurnEvent(current, event, passed));
        flush();
      },
      stepMs: (later = 0) => {
        const { row, plan } = planOf(messages());
        const keys = planTimes.planStepKeys(plan.steps);
        return keys.map((key) => planTimes.planStepMs(times().get(row.id)?.get(key), now() + later));
      },
      run: () => runOf(messages(), lines()),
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
  const gate = (step: number) => join(root, `${status}-${step}.go`);
  const openGate = (step: number, ms: number) => {
    window.pass(ms);
    writeFileSync(gate(step), "");
  };
  agents.on("event", window.receive);
  try {
    writeFileSync(
      stepsFile,
      JSON.stringify([
        planAt(1),
        say("I read the notes first.", "commentary"),
        { gate: gate(2) },
        planAt(2),
        { gate: gate(3) },
        planAt(3),
        { gate: gate(4), status },
      ]),
    );
    await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: "Make the new list." }));
    const runs = (step: number) => {
      const plan = window.messages().findLast((message) => message.kind === "plan")?.plan;
      return plan?.steps[step - 1]?.status === "inProgress";
    };
    await until(() => runs(1), "step 1 runs");
    openGate(2, FIRST_MS);
    await until(() => runs(2), "step 2 runs");
    const { row, plan } = planOf(window.messages());
    assert.equal(window.run(), "running");
    assert.equal(planTitle(plan, window.run() === "stopped"), "Plan · 5 steps");
    assert.deepEqual(marksOf({ row, plan }, window.run()), ["done", "active", "pending", "pending", "pending"]);
    const whileStep2Runs = window.stepMs();
    const aSecondLater = window.stepMs(1_000);
    assert.deepEqual(whileStep2Runs, [FIRST_MS, 0, undefined, undefined, undefined]);
    assert.deepEqual(
      aSecondLater,
      [FIRST_MS, 1_000, undefined, undefined, undefined],
      "Only the time of the running step rises.",
    );

    openGate(3, SECOND_MS);
    await until(() => runs(3), "step 3 runs");
    openGate(4, LAST_MS);
    await idle();
    const stopped = planOf(window.messages());
    const turnId = stopped.row.turnId ?? "";
    const stoppedMarks = ["done", "done", "stopped here", "pending", "pending"];
    assert.equal(window.run(), "stopped");
    assert.equal(planTitle(stopped.plan, window.run() === "stopped"), "Plan · 5 steps · Stopped");
    assert.deepEqual(marksOf(stopped, window.run()), stoppedMarks);
    const afterTheStop = window.stepMs();
    assert.deepEqual(afterTheStop.slice(0, 2), [FIRST_MS, SECOND_MS], "Done steps keep their times.");
    const line = window.steps.work(turnId, undefined);
    assert.equal(line.state, status === "failed" ? "failed" : "stopped");
    assert.equal(line.ms, FIRST_MS + SECOND_MS + LAST_MS, "The line of the turn has the total time.");

    const stored = toAgentMessages((await runCauseEffect(agents.readConversation(agent.id))).messages, agent.id);
    const afterReload = createRoot((dispose) => {
      const times = reloadedPlanTimes.createPlanWatch()(stored, Date.now()).get(stopped.row.id);
      const steps = createTurnSteps({ messages: () => stored, lines: () => ({}), activeTurnId: () => null });
      const total = steps.work(turnId, undefined);
      dispose();
      return { times, total };
    });
    const trace = stored.find((message) => message.turnId === turnId && message.trace)?.trace;
    assert.ok(trace?.endedAt, "The app keeps the start and the end of the turn.");
    assert.equal(afterReload.times, undefined, "After a reload no step has a time.");
    assert.equal(runOf(stored, {}), "stopped");
    assert.deepEqual(marksOf(planOf(stored), runOf(stored, {})), stoppedMarks);
    assert.equal(afterReload.total.ms, Date.parse(trace.endedAt) - Date.parse(trace.startedAt));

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

    const nextMessage = planContinueMessage(stopped.plan, 3);
    assert.ok(nextMessage);
    assert.equal(nextMessage, `Continue with step 3: ${STEPS[2]}`);
    writeFileSync(stepsFile, JSON.stringify([say("I go on with step 3.")]));
    await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: nextMessage }));
    await idle();
    assert.equal(window.run(), "ended", "After the next turn the old plan does not offer to go on.");
    report.cases[status] = {
      whileStep2Runs,
      aSecondLater,
      afterTheStop,
      totalMs: line.ms,
      totalAfterReloadMs: afterReload.total.ms,
      nextMessage,
    };
  } finally {
    agents.off("event", window.receive);
    window.dispose();
  }
}

const planOfSteps = (steps: readonly [string, ConversationPlanStep["status"]][], stopped = false): Plan => ({
  explanation: null,
  steps: steps.map(([text, status], index) => ({ id: `${index}`, text, status })),
  stopped,
});

function changedPlans(): void {
  const { createPlanWatch, planStepKeys, planStepMs } = planTimes;
  assert.deepEqual(planStepKeys([{ text: "A" }, { text: "A" }]), ["1:A", "2:A"]);
  const open = (id: string) => {
    const watch = createPlanWatch();
    return (at: number, ...steps: [string, ConversationPlanStep["status"]][]) => {
      const row = { id, kind: "plan", createdAt: new Date(0).toISOString(), streaming: true, plan: planOfSteps(steps) };
      const times = watch([row], at).get(id);
      return (text: string, now: number, copy = 1) => planStepMs(times?.get(`${copy}:${text}`), now);
    };
  };

  const note = open("changed");
  note(0, ["A", "inProgress"], ["B", "pending"]);
  const moved = note(4_000, ["New", "pending"], ["A", "completed"], ["B", "inProgress"]);
  assert.equal(moved("A", 9_000), 4_000, "A step keeps its time when the agent puts a step before it.");
  assert.equal(moved("B", 9_000), 5_000);
  const renamed = note(9_000, ["New", "pending"], ["A", "completed"], ["B, in full", "inProgress"]);
  assert.equal(renamed("B, in full", 12_000), undefined, "New words for the running step do not start a new time.");

  const jump = open("jumped");
  jump(0, ["A", "inProgress"], ["B", "pending"]);
  const jumped = jump(4_000, ["A", "completed"], ["B", "completed"]);
  assert.equal(jumped("B", 9_000), undefined, "A step that was never seen at work has no time.");

  const repeat = open("twice");
  repeat(0, ["A", "inProgress"], ["A", "pending"]);
  const twice = repeat(2_000, ["A", "completed"], ["A", "inProgress"]);
  assert.deepEqual([twice("A", 5_000), twice("A", 5_000, 2)], [2_000, 3_000], "Two equal steps have two times.");
  report.cases["changed plans"] = "passed";
}

function endsOfThePlan(): void {
  const turn = { streaming: false, waiting: false, replaced: false, end: undefined };
  const steps: [string, ConversationPlanStep["status"]][] = [
    ["A", "completed"],
    ["B", "inProgress"],
  ];
  const cut = planOfSteps(steps, true);
  const { planContinue, planRun } = planTimes;
  assert.equal(planRun(cut, turn), "stopped");
  assert.equal(
    planRun(cut, { ...turn, end: "ended" }),
    "ended",
    "A turn that the app itself continues is not stopped.",
  );
  assert.equal(planRun(cut, { ...turn, replaced: true }), "ended");
  assert.equal(
    planRun(planOfSteps(steps.slice(0, 1), true), turn),
    "ended",
    "A plan with no open step is not stopped.",
  );
  assert.equal(planRun(planOfSteps(steps), turn), "ended", "A turn that ended well is not stopped.");
  assert.equal(planRun(planOfSteps(steps), { ...turn, streaming: true, waiting: true }), "waiting");
  const chat = { channel: false, turnRuns: false, canSend: true, sent: false };
  assert.equal(planContinue(chat), "on");
  assert.equal(planContinue({ ...chat, sent: true }), "off", "One card sends one message.");
  assert.equal(planContinue({ ...chat, canSend: false }), "off");
  assert.equal(planContinue({ ...chat, turnRuns: true }), "hidden");
  assert.equal(planContinue({ ...chat, channel: true }), "hidden");
  report.cases["ends of the plan"] = "passed";
}

try {
  changedPlans();
  endsOfThePlan();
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
