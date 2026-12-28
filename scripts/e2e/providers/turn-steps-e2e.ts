import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  AGENT_PROVIDERS,
  type AgentEvent,
  type AgentProviderId,
  type AgentTaskWork,
  agentStepActivity,
  type ConversationTurnTrace,
  defaultProviderModel,
  isAgentEvent,
  isConversationTurnTrace,
} from "@dani-dex/contracts/ipc";
import {
  decodeTeamProtocolV1CurrentEvent,
  encodeTeamProtocolV1CurrentEvent,
} from "@dani-dex/contracts/team-protocol/v1-adapter";
import {
  decodeTeamProtocolV8BaseCurrentEvent,
  encodeTeamProtocolV8BaseCurrentEvent,
} from "@dani-dex/contracts/team-protocol/v8-base-adapter";
import { sourceText } from "@dani-dex/i18n/source";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import { decodeScopedAgentEvent } from "../../../src/preload/agent-event-decoding";
import { decodeConversationPageFromMain } from "../../../src/preload/conversation-decoding";
import type { HermesStep } from "../../provider-fakes/agents/hermes-script";
import { installFakeAgent } from "../../provider-fakes/host";
import { startJoinedServer } from "./turn-steps-joined-server";

type Progress = Extract<AgentEvent, { type: "turn-progress" }>;

const OUT = resolve(import.meta.dirname, "../../../.dani-build/turn-steps-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-turn-steps-"));
const home = join(root, "home");
const userData = join(root, "user-data");
const fakeCodex = join(root, "bin", "codex");
const fakeHermes = join(root, "bin", "hermes");
const stepsFile = join(root, "steps.json");
const scriptsFile = join(root, "scripts.json");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_HERMES_ROOT = join(home, "hermes-root");
process.env.CODEX_HOME = join(home, ".codex");
process.env.DANI_DEX_CODEX_PATH = fakeCodex;
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

const PICTURE = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const command = (text: string) => ({ type: "commandExecution", command: text, cwd: "/tmp" });
const appTool = (server: string, tool: string) => ({ type: "mcpToolCall", server, tool, arguments: {} });
const ownTool = (tool: string) => ({ type: "dynamicToolCall", namespace: "dani", tool, arguments: {} });
const appFailed = (message: string) => ({ status: "failed", error: { message } });
const ANSWER = { say: "The work is done.", startPhase: "final_answer", phase: "final_answer" };

const CODEX_STEPS = [
  { item: { type: "reasoning", summary: ["I plan the work."] } },
  { item: command("bun install"), end: { exitCode: 0 } },
  { item: appTool("linear", "create_issue"), end: appFailed("The issue has no title.") },
  { item: appTool("linear", "create_issue") },
  { item: command("bun test"), end: { status: "failed", exitCode: 1, aggregatedOutput: "2 tests failed" } },
  {
    item: command("rm -rf build"),
    ask: { method: "item/commandExecution/requestApproval", params: { command: "rm -rf build" } },
    denied: { status: "declined" },
  },
  {
    item: appTool("linear", "delete_issue"),
    ask: {
      method: "mcpServer/elicitation/request",
      params: {
        itemId: null,
        serverName: "linear",
        mode: "form",
        message: "Allow linear to delete an issue?",
        requestedSchema: { type: "object", properties: {} },
        _meta: { codex_approval_kind: "mcp_tool_call" },
      },
    },
    denied: appFailed("The user rejected the call."),
  },
  { item: appTool("computer_use", "click") },
  {
    item: { type: "imageGeneration" },
    end: { status: "failed", failure: { message: "The picture service is busy." } },
  },
  { item: { type: "imageGeneration" }, end: { result: PICTURE } },
  {
    item: ownTool("search_memories"),
    ask: {
      method: "item/tool/call",
      params: { callId: "search", namespace: "dani", tool: "search_memories", arguments: { query: "tea" } },
    },
  },
  { item: ownTool("read_local_skill") },
  {
    ask: {
      method: "item/tool/requestUserInput",
      params: {
        questions: [{ id: "color", header: "Color", question: "Which color?", options: null, isSecret: false }],
      },
    },
  },
  { item: appTool("notion", "search"), end: appFailed("Notion does not answer.") },
  ANSWER,
];
const FAILED_STEPS = [
  { ...ANSWER, say: "I start the work." },
  { item: command("bun install"), end: { exitCode: 0 } },
  { fail: "The model stopped." },
];
const THREAD_STEPS = [
  { item: command("bun install"), end: { exitCode: 0 } },
  { item: appTool("linear", "create_issue"), ms: 400 },
  ANSWER,
];
const ENGINE_HASH = "1a2b3c4d";
const DANI_STEPS: HermesStep[] = [
  { call: "skill view (weekly-report)", kind: "read", status: "completed" },
  { call: "memory add: user", kind: "other", status: "completed" },
  { call: "delegate: Read the notes", kind: "execute", status: "completed" },
  { call: `mcp__editor_linear_${ENGINE_HASH}__create_issue`, kind: "other", status: "completed" },
  { call: `mcp__editor_computer_use_${ENGINE_HASH}__click`, kind: "other", status: "completed" },
  { call: `mcp__editor_dani_${ENGINE_HASH}__remember`, kind: "other", status: "completed" },
  { call: `mcp__editor_dani_${ENGINE_HASH}__read_local_skill`, kind: "other", status: "completed" },
  { call: `mcp__editor_dani_${ENGINE_HASH}__generate_image`, kind: "other", status: "completed" },
  { call: `mcp__editor_dani_browser_${ENGINE_HASH}__open`, kind: "other", status: "completed" },
  {
    call: "tool_call",
    kind: "other",
    status: "completed",
    input: { name: `mcp__editor_notion_${ENGINE_HASH}__search`, arguments: { query: "tea" } },
  },
  { call: "terminal: bun test", kind: "execute", status: "failed", result: "terminal result\n- **exit_code:** 1" },
  { call: "read: missing.md", kind: "read", status: "failed", result: "The file does not exist." },
  { call: "terminal: rm -rf build", kind: "execute", status: "completed", asks: true },
  { say: "The Dani work is done." },
];

interface TurnReport {
  facts: readonly string[];
  live: readonly string[];
  trace: ConversationTurnTrace;
  events: readonly Progress[];
}

const STOPPED_STEPS: HermesStep[] = [
  { say: "I start the work." },
  { call: "read: notes.md", kind: "read", status: "completed" },
  { gate: "never" },
];

const report: {
  passed: boolean;
  codex?: TurnReport;
  dani?: TurnReport;
  failedTurn?: ConversationTurnTrace;
  stoppedTurn?: ConversationTurnTrace;
  thread?: readonly AgentTaskWork[];
  joinedThread?: readonly AgentTaskWork[];
  answerError?: string;
  error?: string;
} = { passed: false };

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

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

writeFileSync(stepsFile, JSON.stringify([ANSWER]));
writeFileSync(scriptsFile, JSON.stringify({ work: DANI_STEPS, stop: STOPPED_STEPS }));
await installFakeAgent(fakeCodex, "codex-stream", {
  FAKE_STEPS_FILE: stepsFile,
  FAKE_MODEL: defaultProviderModel("codex"),
});
await installFakeAgent(fakeHermes, "hermes-script", { FAKE_SCRIPTS: scriptsFile, FAKE_GATES: root });
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "codex",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "codex" && provider !== "dani"),
});

let stopJoined = async () => {};
const progress: Progress[] = [];
const works: AgentTaskWork[] = [];
agents.on("event", (event) => {
  if (event.type === "turn-progress") progress.push(event);
  if (event.type === "turn-progress" || event.type === "agent-tasks-changed")
    assert.deepEqual(
      decodeScopedAgentEvent(structuredClone({ serverId: "local", event })).event,
      event,
      "The window gets the whole event.",
    );
  if (event.type === "agent-tasks-changed")
    for (const task of event.snapshot.tasks) {
      if (task.work) works.push(task.work);
    }
  if (event.type === "approval")
    runCauseEffect(agents.respondToApproval({ requestId: event.approval.requestId, decision: "decline" })).catch(fail);
  if (event.type === "prompt") {
    const [question] = event.questions;
    const answer = question?.options?.at(-1)?.label ?? "Blue";
    runCauseEffect(
      agents.respondToPrompt({ requestId: event.requestId, answers: { [question?.id ?? ""]: [answer] } }),
    ).catch(fail);
  }
});
function fail(error: unknown): void {
  report.answerError = String(error);
}

async function createAgent(name: string, provider: AgentProviderId) {
  const agent = await runCauseEffect(
    agents.createAgent({
      name,
      description: "Counts the steps of a turn.",
      avatarSeed: "turn-steps",
      avatarHue: null,
      initialMessage: "Start.",
      provider,
    }),
  );
  await idle(agent.id);
  return agent;
}

function idle(agentId: string) {
  return waitFor("the turn to end", () => {
    const { deliveries } = agents.listQueue(agentId);
    return (
      deliveries.length > 0 &&
      deliveries.every((delivery) => ["completed", "failed", "interrupted", "cancelled"].includes(delivery.status))
    );
  });
}

function savedTrace(agentId: string, turnId: string): ConversationTurnTrace {
  const threadId = store.list().find((agent) => agent.id === agentId)?.threadId ?? "";
  const { messages } = database.readConversation(agentId, threadId);
  const trace = messages.find((message) => message.turnId === turnId && message.trace)?.trace;
  assert.ok(isConversationTurnTrace(trace), "The chat keeps the steps of the turn.");
  const page = database.readConversationPage(agentId, threadId, { type: "latest" }, 50);
  const shown = decodeConversationPageFromMain(structuredClone(page)).messages;
  assert.deepEqual(
    shown.find((message) => message.turnId === turnId && message.trace)?.trace,
    trace,
    "The window gets the whole saved trace.",
  );
  return trace;
}

async function runTurn(agentId: string, text: string) {
  progress.length = 0;
  await runCauseEffect(agents.sendMessage({ agentId, text }));
  await waitFor("the turn to start", () => progress.length > 0);
  await idle(agentId);
  const events = [...progress];
  const turnId = events[0]?.turnId ?? "";
  assert.ok(events.every((event) => event.turnId === turnId && isAgentEvent(event)));
  return { events, trace: savedTrace(agentId, turnId) };
}

function checkCount(events: readonly Progress[], trace: ConversationTurnTrace): void {
  const seen = new Set<string>();
  for (const event of events) {
    if (event.stepId) seen.add(event.stepId);
    assert.equal(event.steps, seen.size, "Each event holds the number of steps so far.");
    assert.equal(event.startedAt, trace.startedAt, "Each event holds the start of the turn.");
    assert.equal(
      event.detail === sourceText("status.agent.toolStepFailed"),
      event.failed === true,
      `${event.detail}: only a step that failed has the text of a failure.`,
    );
    if (event.declined && event.ended) assert.equal(event.detail, sourceText("status.agent.toolResultReviewing"));
    assert.ok(event.failed || !event.error, `${event.detail}: only a step that failed has an error.`);
    assert.equal(event.activity === "reviewing", event.ended === true, `${event.detail}: a step that ended is closed.`);
  }
  const saved = trace.steps.filter((step) => step.kind === "tool");
  assert.equal(trace.stepCount, seen.size, "The saved number is the live number.");
  assert.deepEqual(
    saved.map((step) => step.id),
    [...seen],
    "The saved steps are the live steps.",
  );
  assert.equal(
    events.filter((event) => event.activity && event.activity !== "reviewing").length,
    seen.size,
    "A window that counts without step ids still gets the same number.",
  );
  for (const step of saved) {
    const own = events.filter((event) => event.stepId === step.id);
    assert.ok(agentStepActivity(step.activity), `${step.activity}: a window of today has an icon for the saved step.`);
    assert.equal(own.filter((event) => event.ended).length, 1, `${step.text}: one event says that the step ended.`);
    assert.ok(
      own.every((event) => event.stepActivity === step.activity && event.app === step.app),
      `${step.text}: the kind is the same at the start, at the end and in the chat.`,
    );
  }
}

function facts(trace: ConversationTurnTrace) {
  return trace.steps
    .filter((step) => step.kind === "tool")
    .map((step) =>
      [
        step.app ? `${step.activity}:${step.app}` : step.activity,
        ...(["failed", "declined", "retried", "failedForGood"] as const).filter((mark) => step[mark]),
      ].join(" "),
    );
}

const liveMarks = (events: readonly Progress[]) =>
  events
    .filter((event) => event.ended)
    .map((event) => (event.declined ? "declined" : event.failed ? "failed" : "worked"));

const turnReport = ({ events, trace }: { events: Progress[]; trace: ConversationTurnTrace }): TurnReport => ({
  facts: facts(trace),
  live: liveMarks(events),
  trace,
  events,
});

try {
  await runCauseEffect(agents.initialize());
  const codex = await createAgent("Codex steps", "codex");

  writeFileSync(stepsFile, JSON.stringify(CODEX_STEPS));
  const work = await runTurn(codex.id, "Do the work.");
  report.codex = turnReport(work);
  checkCount(work.events, work.trace);
  assert.equal(work.trace.result, "completed");
  assert.ok(
    work.events.some((event) => event.detail === sourceText("status.agent.memoriesSearched", { count: 0 })),
    "The event of a memory search is one of the counted events.",
  );
  assert.equal(
    work.events.findLast((event) => event.failed)?.error,
    "Notion does not answer.",
    "A step that failed keeps its error in the live event.",
  );
  assert.deepEqual(facts(work.trace), [
    "running",
    "app:linear failed retried",
    "app:linear",
    "running failed",
    "running failed declined",
    "app:linear failed declined",
    "computer",
    "media failed retried",
    "media",
    "memory",
    "skill",
    "working",
    "app:notion failed failedForGood",
  ]);
  assert.deepEqual(liveMarks(work.events), [
    "worked",
    "failed",
    "worked",
    "worked",
    "declined",
    "declined",
    "worked",
    "failed",
    "worked",
    "worked",
    "worked",
    "worked",
    "failed",
  ]);

  for (const event of work.events) {
    const oldest = encodeTeamProtocolV1CurrentEvent(event);
    const newest = encodeTeamProtocolV8BaseCurrentEvent(event);
    assert.ok(oldest && newest);
    assert.deepEqual(decodeTeamProtocolV1CurrentEvent(JSON.parse(oldest)), { kind: "known", event });
    assert.deepEqual(decodeTeamProtocolV8BaseCurrentEvent(JSON.parse(newest)), { kind: "known", event });
  }

  writeFileSync(stepsFile, JSON.stringify(FAILED_STEPS));
  const broken = await runTurn(codex.id, "Do the work that stops.");
  report.failedTurn = broken.trace;
  checkCount(broken.events, broken.trace);
  assert.equal(broken.trace.result, "failed", "The chat keeps the result of the turn.");
  assert.deepEqual(facts(broken.trace), ["running"]);

  writeFileSync(stepsFile, JSON.stringify(THREAD_STEPS));
  progress.length = 0;
  works.length = 0;
  const joined = await startJoinedServer(userData, agents, mailbox);
  stopJoined = joined.stop;
  const task = await runCauseEffect(agents.startTask({ agentId: codex.id, text: "Do the work in a thread." }));
  await waitFor("the second step of the thread", () => works.at(-1)?.steps === 2);
  const listed = (await joined.current.list(codex.id)).find((entry) => entry.id === task.id);
  const released = (await joined.released.list(codex.id)).find((entry) => entry.id === task.id);
  assert.equal(listed?.state, "running");
  assert.deepEqual(listed.work, works.at(-1), "A joined client lists the work of a thread.");
  assert.ok(released && !("work" in released), "A released client gets the threads as before.");
  await waitFor("the thread to end", () =>
    agents.listTasks(codex.id).tasks.some((entry) => entry.id === task.id && entry.outcome === "completed"),
  );
  report.thread = works;
  assert.equal(works[0]?.steps, 0, "A thread shows its start before the first step.");
  assert.deepEqual({ ...works.at(-1), startedAt: "" }, { startedAt: "", steps: 2, activity: "app", app: "linear" });
  assert.ok(
    works.every((entry) => Math.abs(Date.parse(entry.startedAt) - Date.parse(works[0]?.startedAt ?? "")) < 1_000),
    "The start of a thread stays the same.",
  );
  assert.ok(
    agents.listTasks(codex.id).tasks.every((entry) => !entry.work),
    "A thread that ended has no work.",
  );
  await waitFor("the end of the thread on both joined clients", () =>
    [joined.current, joined.released].every(({ events }) => events.at(-1)?.outcome === "completed"),
  );
  report.joinedThread = joined.current.events.flatMap((entry) => entry.work ?? []);
  assert.deepEqual(report.joinedThread, works, "A joined client gets each change of the work.");
  assert.ok(
    joined.released.events.every((entry) => !("work" in entry)),
    "A released client gets the thread events as before.",
  );

  const dani = await createAgent("Dani steps", "dani");
  const daniWork = await runTurn(dani.id, "Please run:work");
  report.dani = turnReport(daniWork);
  checkCount(daniWork.events, daniWork.trace);
  assert.deepEqual(facts(daniWork.trace), [
    "skill",
    "memory",
    "delegating",
    "app:linear",
    "computer",
    "memory",
    "skill",
    "media",
    "browsing",
    "app:notion",
    "running failed",
    "reading failed failedForGood",
    "running failed declined",
  ]);

  progress.length = 0;
  await runCauseEffect(agents.sendMessage({ agentId: dani.id, text: "Please run:stop" }));
  const lastEvent = await waitFor("the step before the stop", () => progress.find((event) => event.ended));
  await runCauseEffect(agents.interrupt(dani.id, lastEvent.turnId));
  await idle(dani.id);
  report.stoppedTurn = savedTrace(dani.id, lastEvent.turnId);
  assert.equal(report.stoppedTurn.result, "interrupted", "The chat keeps that a person stopped the turn.");
  assert.deepEqual(facts(report.stoppedTurn), ["reading"]);
  assert.equal(report.answerError, undefined);
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await stopJoined();
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
