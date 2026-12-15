import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  AGENT_PROVIDERS,
  type AgentEvent,
  type BrowserTab,
  COMPUTER_USE_MCP_SERVER_ID,
  COMPUTER_USE_MCP_SERVER_NAME,
  decodeUsageTokens,
  type McpServerConfig,
  parseRoutineRunConversationEventItemType,
} from "@openbot/contracts/ipc";
import type { DynamicRecord } from "@openbot/contracts/runtime-values";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import { getRecord, getString } from "../../../src/backend/protocol";

const OUT = resolve(import.meta.dirname, "../../../.openbot-build/routine-fresh-session-e2e");
const root = await mkdtemp(join(tmpdir(), "openbot-routine-session-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const fakeHermes = join(root, "hermes");
const fakeLog = join(root, "hermes.jsonl");
const fakeScenarios = join(root, "scenarios.json");
const fakeHold = join(root, "hold");
const subagentHold = join(root, "hold-subagent");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.OPENBOT_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { OpenBotDatabase } = await import("../../../src/backend/openbot-database");
const { NO_PROVIDER_CREDENTIALS } = await import("../../../src/backend/providers/provider-drivers");
const { installFakeAgent } = await import("../../provider-fakes/host");

const BASE_TOKENS = 3_000;
const HISTORY_CHARACTERS = 45_000;
// What a routine session's first request is made of: BASE_TOKENS, plus about 20,400 characters of developer
// instructions that every turn carries, about 1,400 characters of routine-run rules, and the chat handoff,
// which ROUTINE_HANDOFF_CHARACTERS caps at 8,000 characters and which this run respects. That is about
// 8,900 tokens before the handoff, so 12,000 fits the handoff at its cap and still catches the handoff
// outgrowing that cap or the preamble ballooning. It is not a limit on the preamble being big.
const ROUTINE_INPUT_LIMIT = 12_000;
const ROUTINE_MARK = "ROUTINE-CHECK";
const SECOND_MARK = "ROUTINE-SECOND";
const SUBAGENT_MARK = "SUBAGENT-RUN";
const VAULT_ORIGIN = "https://routine.openbot.test";
const VAULT_LOGIN = "routine-login";
const PASSWORD = "fixture-routine-password";
const CODE = "739182";

const browserCall = (tool: string, args?: DynamicRecord) => ({ server: "openbot_browser", tool, args });
const secret = (method: "password" | "authenticator", withCode = false) =>
  browserCall("submit_secret", {
    tabId: "routine-tab",
    loginId: VAULT_LOGIN,
    method,
    digits: 6,
    targets: [{ kind: "css", selector: "#secret" }, ...(withCode ? [{ kind: "css", selector: "#code" }] : [])],
    submission: "click",
    submitTarget: { kind: "css", selector: "#submit" },
  });

const scenarios = [
  {
    mark: SECOND_MARK,
    reply: "Second routine report: the docs are current.",
    calls: [{ server: "openbot", tool: "await_event", args: { note: "Report when the docs change." } }],
  },
  { mark: SUBAGENT_MARK, delegate: "Check the logs", holdFile: subagentHold },
  {
    mark: ROUTINE_MARK,
    reply: "Routine report {run}: the build is green.",
    holdFile: fakeHold,
    calls: [
      browserCall("tools/list"),
      browserCall("open", { url: VAULT_ORIGIN }),
      browserCall("list_logins", { tabId: "routine-tab" }),
      secret("password"),
      secret("authenticator"),
      secret("password", true),
    ],
  },
];

interface LogEntry {
  event: string;
  sessionId: string;
  turnId?: string;
  scenario?: string;
  text?: string;
  raw?: string;
  mcpServers?: string[];
  tool?: string;
  tools?: { name: string }[];
  result?: { success: boolean; contentItems: { type: string; text?: string }[] };
  error?: { message: string };
}

interface TurnReport {
  name: string;
  threadId: string;
  turnId: string;
  inputCharacters: number;
  recordedInputTokens: number;
  sessionId: string;
}

const report: {
  mainSession?: { before: string; after: string };
  threadStarts: Omit<LogEntry, "text">[];
  closedThreads: string[];
  subagentSessionOpenWhileWorking?: boolean;
  turns: TurnReport[];
  routineAnswersInChat: string[];
  routineThreads: { routine: string; taskId: string; threadId: string; title: string; answers: string[] }[];
  whileHeld?: { chatTurn: string; secondRoutineRun: string; heldRunStatus: string };
  runStatuses?: string[];
  runMarkersInChat?: string[];
  waitInRoutineThread?: unknown[];
  digestInNextTurn?: { marker: boolean; answers: string[] };
  chatRoutine?: { threads: number; answersInChat: number; runStatus: string };
  checks: { name: string; passed: boolean }[];
  passed: boolean;
  error?: string;
} = {
  threadStarts: [],
  closedThreads: [],
  turns: [],
  routineAnswersInChat: [],
  routineThreads: [],
  checks: [],
  passed: false,
};

const unused = () => Effect.die(new Error("Not used by this check."));
let tab: BrowserTab | undefined;
const fills: string[] = [];
let takeoverRequests = 0;
const browser: AgentBrowserHost = {
  listTabs: () => (tab ? [tab] : []),
  toolCanUseTab: (params, tabId) =>
    (tab ? [tab] : []).some(
      (candidate) =>
        candidate.id === tabId &&
        candidate.ownerAgentId === params.ownerAgentId &&
        candidate.ownerThreadId === params.threadId,
    ),
  prepareSecret: (params) =>
    Effect.sync(() => {
      assert.equal(params.ownerAgentId, tab?.ownerAgentId);
      assert.equal(params.threadId, tab?.ownerThreadId);
      const args = getRecord(params, "arguments");
      const method = getString(args, "method");
      assert.ok(method === "password" || method === "authenticator");
      const targets = args?.targets;
      const withCode = method === "password" && Array.isArray(targets) && targets.length > 1;
      return {
        request: { method, origin: VAULT_ORIGIN, digits: 6 },
        agentScriptedOrigin: false,
        vaultFillable: true,
        withCode,
        submit: (value, vault, code) =>
          Effect.sync(() => {
            assert.equal(value, method === "password" ? PASSWORD : CODE);
            assert.equal(vault, true);
            assert.equal(code, withCode ? CODE : undefined);
            fills.push(withCode ? "password+code" : method);
            return "submitted" as const;
          }),
        cancel: () => {},
      };
    }),
  beginTakeover: unused,
  endTakeover: () => {},
  resolveUploadTarget: unused,
  handleDynamicTool: (params) =>
    Effect.sync(() => {
      assert.equal(params.tool, "open");
      tab = {
        id: "routine-tab",
        title: "Sign in",
        url: VAULT_ORIGIN,
        loading: false,
        ownerThreadId: params.threadId,
        ownerAgentId: params.ownerAgentId ?? null,
      };
      return { success: true, contentItems: [{ type: "inputText" as const, text: JSON.stringify(tab) }] };
    }),
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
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

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

function fakeEntries(): LogEntry[] {
  let text = "";
  try {
    text = readFileSync(fakeLog, "utf8");
  } catch {
    return [];
  }
  // A writer may be mid-line: the piece after the last newline is not whole yet.
  return text
    .split("\n")
    .slice(0, -1)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function sessionClosed(sessionId: string): boolean {
  return fakeEntries().some((entry) => entry.event === "session/close" && entry.sessionId === sessionId);
}

function instructionsOf(entry: LogEntry | undefined): string {
  return (
    /<openbot-developer-instructions>\n([\s\S]*?)\n<\/openbot-developer-instructions>/u.exec(entry?.raw ?? "")?.[1] ??
    ""
  );
}

function pass(name: string, condition: boolean, detail?: string) {
  report.checks.push({ name, passed: condition });
  assert.ok(condition, detail ? `${name}: ${detail}` : name);
}

await writeFile(fakeScenarios, JSON.stringify({ baseTokens: BASE_TOKENS, scenarios }));
await installFakeAgent(fakeHermes, "hermes", { FAKE_LOG: fakeLog, FAKE_SCENARIOS: fakeScenarios });
const database = new OpenBotDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "dani",
  credentials: {
    ...NO_PROVIDER_CREDENTIALS,
    mcpServers: (): McpServerConfig[] => agents.enabledMcpServers(),
  },
  passwordVault: {
    connected: () => true,
    loginsFor: (origin) => {
      assert.equal(origin, VAULT_ORIGIN);
      return Effect.succeed([
        { id: VAULT_LOGIN, title: "Routine", username: "routine@example.test", hasOneTimePassword: true },
      ]);
    },
    secretFor: (id, origin, kind) => {
      assert.equal(id, VAULT_LOGIN);
      assert.equal(origin, VAULT_ORIGIN);
      return Effect.succeed(kind === "password" ? PASSWORD : CODE);
    },
  },
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  computerUseMcpServer: () => ({
    id: COMPUTER_USE_MCP_SERVER_ID,
    name: COMPUTER_USE_MCP_SERVER_NAME,
    transport: "stdio",
    enabled: true,
    command: fakeHermes,
    args: [],
    env: [],
    envPassthrough: [],
    workingDirectory: "",
    url: "",
    headers: [],
  }),
});
agents.on("event", (event: AgentEvent) => {
  if (event.type === "browser-takeover-requested") takeoverRequests += 1;
});
let connection: DatabaseSync | null = null;
const sqlite = () => {
  connection ??= new DatabaseSync(database.path);
  return connection;
};
const closeReader = () => connection?.close();

function usageOf(turnId: string): { sessionId: string; input: number } | null {
  const rows = sqlite()
    .prepare("SELECT session_id, tokens_json FROM agent_usage_records WHERE turn_id = ?")
    .all(turnId)
    .map((row) => ({
      sessionId: String(row.session_id),
      tokens: decodeUsageTokens(JSON.parse(String(row.tokens_json))),
    }));
  const first = rows[0];
  if (!first) return null;
  const input = rows.reduce(
    (sum, row) =>
      sum + (row.tokens.uncachedInput ?? 0) + (row.tokens.cachedInput ?? 0) + (row.tokens.cacheCreation ?? 0),
    0,
  );
  return { sessionId: first.sessionId, input };
}

function mainSession(threadId: string): string[] {
  return sqlite()
    .prepare("SELECT external_session_id FROM projection_provider_sessions WHERE thread_id = ? AND state = 'active'")
    .all(threadId)
    .map((row) => String(row.external_session_id));
}

async function settled(deliveryId: string, label: string, timeoutMs?: number) {
  const status = await waitFor(
    label,
    () => {
      const value = mailbox.getDelivery(deliveryId)?.delivery.status;
      return value === "completed" || value === "failed" || value === "interrupted" ? value : null;
    },
    timeoutMs,
  );
  assert.equal(status, "completed", `${label}: ${mailbox.getDelivery(deliveryId)?.delivery.error ?? status}`);
  const turnId = mailbox.getDelivery(deliveryId)?.delivery.turnId;
  assert.ok(turnId, `${label}: no turn ID`);
  return turnId;
}

async function send(agentId: string, text: string, label: string, timeoutMs?: number) {
  const receipt = await runCauseEffect(agents.sendMessage({ agentId, text }));
  const deliveryId = receipt.deliveries[0]?.id;
  assert.ok(deliveryId, `${label}: no delivery`);
  return settled(deliveryId, label, timeoutMs);
}

function routineThread(agentId: string, routineId: string, mark: string) {
  const tasks = agents.listTasks(agentId).tasks.filter((task) => task.routineId === routineId);
  assert.equal(tasks.length, 1, `routine ${routineId}: ${tasks.length} threads`);
  const [task] = tasks;
  assert.ok(task);
  const answers = agents
    .readTask(agentId, task.id)
    .messages.map((message) => message.text)
    .filter((text) => text.startsWith(mark));
  return { routine: routineId, taskId: task.id, threadId: task.threadId, title: task.title, answers };
}

function turnEntry(name: string, entry: LogEntry, turnId: string): TurnReport {
  assert.ok(entry.raw);
  const usage = usageOf(turnId);
  assert.ok(usage, `${name}: no usage records`);
  const result: TurnReport = {
    name,
    threadId: entry.sessionId,
    turnId,
    inputCharacters: entry.raw.length,
    recordedInputTokens: usage.input,
    sessionId: usage.sessionId,
  };
  report.turns.push(result);
  return result;
}

try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Routines",
      description: "Checks routine sessions.",
      avatarSeed: "routines",
      avatarHue: null,
      initialMessage: "Hello.",
    }),
  );
  const chatThread = await waitFor(
    "the agent's own thread",
    () => store.list().find((a) => a.id === agent.id)?.threadId,
  );
  await waitFor("the first chat turn to end", () =>
    agents
      .listQueue(agent.id)
      .deliveries.every((delivery) => !["queued", "starting", "running"].includes(delivery.status)),
  );
  let lastChatTurnId = "";
  for (let index = 1; index <= 4; index += 1) {
    const filler = `History message ${index}. ${"The quarterly numbers look stable this week. ".repeat(1_000)}`;
    lastChatTurnId = await send(agent.id, filler.slice(0, HISTORY_CHARACTERS), `history message ${index}`);
  }
  const [mainBefore] = mainSession(chatThread);
  assert.ok(mainBefore, "The chat has an active provider session.");
  const lastChatTurn = fakeEntries()
    .filter((entry) => entry.event === "prompt" && entry.sessionId === mainBefore)
    .at(-1);
  assert.ok(lastChatTurn);
  const chatTurn = turnEntry("last history turn", lastChatTurn, lastChatTurnId);
  pass("The chat session holds about 45,000 tokens", chatTurn.recordedInputTokens >= 45_000);

  const routine = agents.createRoutine({
    agentId: agent.id,
    name: "Build check",
    instruction: `${ROUTINE_MARK}: check the build and report.`,
    active: false,
    timezone: "UTC",
    schedule: { kind: "daily", time: "09:00" },
    runIn: "thread",
  });
  const secondRoutine = agents.createRoutine({
    agentId: agent.id,
    name: "Docs check",
    instruction: `${SECOND_MARK}: check the docs and report.`,
    active: false,
    timezone: "UTC",
    schedule: { kind: "daily", time: "10:00" },
    runIn: "thread",
  });
  const buildTurns = () => fakeEntries().filter((item) => item.event === "prompt" && item.scenario === ROUTINE_MARK);
  const routineTurns: TurnReport[] = [];
  for (const run of [1, 2]) {
    if (run === 2) await writeFile(fakeHold, "");
    const queued = await runCauseEffect(agents.testRoutine({ agentId: agent.id, routineId: routine.id }));
    assert.ok(queued.deliveryId, `routine run ${run}: no delivery`);
    const runDeliveryId = queued.deliveryId;
    if (run === 2) {
      await waitFor("the held routine run", () =>
        fakeEntries().some((item) => item.event === "held" && item.turnId === buildTurns()[1]?.turnId),
      );
      await send(agent.id, "Are you there?", "chat turn while a routine runs", 10_000);
      const other = await runCauseEffect(agents.testRoutine({ agentId: agent.id, routineId: secondRoutine.id }));
      assert.ok(other.deliveryId, "second routine: no delivery");
      await settled(other.deliveryId, "second routine run while the first runs", 10_000);
      report.whileHeld = {
        chatTurn: "completed",
        secondRoutineRun: "completed",
        heldRunStatus: mailbox.getDelivery(runDeliveryId)?.delivery.status ?? "missing",
      };
      pass("The held routine run still runs", report.whileHeld.heldRunStatus === "running");
      await rm(fakeHold);
    }
    const turnId = await settled(runDeliveryId, `routine run ${run}`);
    const entry = await waitFor(`routine run ${run} turn`, () => buildTurns().at(run - 1));
    await waitFor(`routine run ${run} session to close`, () => sessionClosed(entry.sessionId));
    routineTurns.push(turnEntry(`routine run ${run}`, entry, turnId));
  }
  const buildThread = routineThread(agent.id, routine.id, "Routine report");
  const docsThread = routineThread(agent.id, secondRoutine.id, "Second routine report");
  report.routineThreads = [buildThread, docsThread];

  const entries = fakeEntries();
  report.threadStarts = entries.filter((entry) => entry.event === "session/new");
  report.closedThreads = entries.filter((entry) => entry.event === "session/close").map((entry) => entry.sessionId);
  const routinePrompts = entries.filter((entry) => entry.event === "prompt" && entry.scenario);
  const routineSessions = new Set(routinePrompts.map((entry) => entry.sessionId));
  const routineStarts = report.threadStarts.filter((entry) => routineSessions.has(entry.sessionId));
  const toolResults = entries.filter((entry) => entry.event === "tool-result");
  const results = toolResults.filter((entry) => entry.tool !== "await_event" && entry.tool !== "tools/list");
  const waitResults = toolResults.filter((entry) => entry.tool === "await_event");
  report.waitInRoutineThread = waitResults.map((entry) => entry.result ?? entry.error ?? null);
  pass(
    "A run in a routine thread can open a wait",
    waitResults.length === 1 &&
      waitResults[0]?.result?.success === true &&
      waitResults[0].turnId === routinePrompts.find((entry) => entry.scenario === SECOND_MARK)?.turnId,
  );
  pass(
    "Routine Vault tool calls succeed",
    results.length === 10 && results.every((entry) => entry.result?.success && !entry.error),
  );
  pass(
    "Each routine fills its saved password and authenticator code, also together in one form",
    fills.join() === "password,authenticator,password+code,password,authenticator,password+code",
  );
  const listed = results.filter((entry) => entry.tool === "list_logins");
  pass(
    "Each routine can discover its saved login",
    listed.length === 2 &&
      listed.every((entry) => {
        const text = entry.result?.contentItems[0]?.text ?? "";
        return text.includes(VAULT_LOGIN) && text.includes("routine@example.test") && text.includes('"connected":true');
      }),
  );
  pass("Saved logins need no user takeover", takeoverRequests === 0);
  pass(
    "Routine browser tabs belong to the routine thread",
    tab?.ownerThreadId === buildThread.threadId && tab.ownerAgentId === agent.id,
  );
  pass(
    "Secrets stay outside provider input and tool results",
    [PASSWORD, CODE].every((value) => !JSON.stringify(entries).includes(value)),
  );
  const routineRule = "In a routine run, first check saved logins with openbot_browser.list_logins";
  pass(
    "Routine sessions receive the saved-login rule",
    routinePrompts.every((entry) => entry.text?.includes(routineRule) && !instructionsOf(entry).includes(routineRule)),
  );
  pass(
    "Discovered browser guidance reports only a sign-in that needs the user",
    buildTurns().every(({ turnId }) => {
      const discovered = toolResults.find((entry) => entry.tool === "tools/list" && entry.turnId === turnId);
      const opened = results.find((entry) => entry.tool === "open" && entry.turnId === turnId);
      return (
        !discovered?.error &&
        discovered?.tools?.some((tool) => tool.name === "list_logins") &&
        JSON.stringify(opened?.result ?? null).includes("report a sign-in that needs the user, not a takeover")
      );
    }),
  );
  pass(
    "Routine guidance reports steps that need a person",
    routinePrompts.every((entry) =>
      entry.text?.includes("do not call request_takeover or submit_secret without loginId"),
    ),
  );
  pass(
    "Each routine run starts one new session",
    routineStarts.length === 3 &&
      routinePrompts.length === 3 &&
      routineSessions.size === 3 &&
      !routineSessions.has(mainBefore),
  );
  pass(
    "Each routine run gets Computer Use",
    routineStarts.every(
      (entry) =>
        entry.mcpServers?.includes(COMPUTER_USE_MCP_SERVER_NAME) &&
        instructionsOf(routinePrompts.find((prompt) => prompt.sessionId === entry.sessionId)).includes(
          `Use ${COMPUTER_USE_MCP_SERVER_NAME} for every GUI task`,
        ),
    ),
  );
  pass(
    "Each routine turn runs in its own session",
    new Set(routineTurns.map((turn) => turn.threadId)).size === 2 &&
      routineTurns.every(
        (turn) => turn.threadId !== mainBefore && routineStarts.some((entry) => entry.sessionId === turn.threadId),
      ),
  );
  pass(
    "Each routine session closes after its run",
    routineStarts.every((entry) => sessionClosed(entry.sessionId)),
  );
  pass(
    "Hermes routine sessions are not registered as persistent provider history",
    routineStarts.every((entry) => {
      const history = sqlite().prepare("SELECT 1 FROM provider_history_imports WHERE external_session_id = ?");
      return !history.get(entry.sessionId);
    }),
  );
  pass(
    "The first routine request stays small",
    routineTurns.every((turn) => turn.recordedInputTokens <= ROUTINE_INPUT_LIMIT),
    routineTurns.map((turn) => turn.recordedInputTokens).join(", "),
  );
  pass(
    "Routine usage belongs to the routine session",
    routineTurns.every((turn) => turn.sessionId === `routine:${turn.threadId}`),
  );
  pass(
    "The second run reads the first run's answer",
    entries.some(
      (entry) =>
        entry.event === "prompt" &&
        entry.sessionId === routineTurns[1]?.threadId &&
        entry.text?.includes("Routine report 1"),
    ),
  );
  const after = mainSession(chatThread);
  report.mainSession = { before: mainBefore, after: after.join(",") };
  pass("The chat keeps its one provider session", after.length === 1 && after[0] === mainBefore);

  const conversation = await runCauseEffect(agents.readConversation(agent.id));
  report.routineAnswersInChat = conversation.messages
    .map((message) => message.text)
    .filter((text) => text.startsWith("Routine report") || text.startsWith("Second routine report"));
  pass("No routine answer shows in the chat", report.routineAnswersInChat.length === 0);
  const runStatuses = () =>
    [routine, secondRoutine].flatMap((item) =>
      agents.listRoutineRuns({ agentId: agent.id, routineId: item.id }).map((run) => run.status),
    );
  report.runStatuses = await waitFor("the routine runs to succeed", () => {
    const statuses = runStatuses();
    return statuses.length === 3 && statuses.every((status) => status === "succeeded") ? statuses : null;
  }).catch(() => runStatuses());
  pass(
    "Each routine run in a routine thread succeeds",
    report.runStatuses.length === 3 && report.runStatuses.every((status) => status === "succeeded"),
  );
  report.runMarkersInChat = (await runCauseEffect(agents.readConversation(agent.id))).messages.flatMap((message) => {
    const event = parseRoutineRunConversationEventItemType(message.itemType);
    return event ? [event.status] : [];
  });
  pass(
    "The chat shows each routine run as a marker",
    report.runMarkersInChat.filter((status) => status === "succeeded").length === 3,
  );
  pass(
    "Both runs of a routine answer in its one thread",
    buildThread.answers.length === 2 && buildThread.title === "Build check",
  );
  pass(
    "Each routine has its own thread",
    docsThread.answers.length === 1 &&
      docsThread.threadId !== buildThread.threadId &&
      docsThread.title === "Docs check",
  );
  const heldChatTurn = fakeEntries().find(
    (entry) => entry.event === "prompt" && entry.sessionId === mainBefore && entry.text?.includes("Are you there?"),
  );
  pass(
    "The chat turn during a routine run reads the earlier run",
    heldChatTurn?.text?.includes("Routine report 1") === true,
  );

  await send(agent.id, "What did the routine find?", "chat turn after the routines");
  const next = fakeEntries()
    .filter((entry) => entry.event === "prompt" && entry.sessionId === mainBefore)
    .at(-1);
  assert.ok(next?.text);
  const answers = ["Routine report 2", "Second routine report"].filter((answer) => next.text?.includes(answer));
  report.digestInNextTurn = { marker: next.text.includes("routine run in its own session"), answers };
  pass("The next chat turn reads the later routine answers", report.digestInNextTurn.marker && answers.length === 2);
  pass(
    "The chat did not resume or restart its session",
    !fakeEntries().some((entry) => entry.event === "session/load" && entry.sessionId === mainBefore) &&
      fakeEntries().filter((entry) => entry.event === "session/new" && entry.sessionId === mainBefore).length === 1 &&
      fakeEntries()
        .filter((entry) => entry.event === "prompt" && !entry.scenario)
        .every((entry) => entry.sessionId === mainBefore) &&
      !sessionClosed(mainBefore),
  );

  const subagentRoutine = agents.createRoutine({
    agentId: agent.id,
    name: "Subagent check",
    instruction: `${SUBAGENT_MARK}: start a subagent and report.`,
    active: false,
    timezone: "UTC",
    schedule: { kind: "daily", time: "12:00" },
    runIn: "thread",
  });
  await writeFile(subagentHold, "");
  const subagentRun = await runCauseEffect(agents.testRoutine({ agentId: agent.id, routineId: subagentRoutine.id }));
  assert.ok(subagentRun.deliveryId, "subagent routine: no delivery");
  const subagentTurn = await waitFor("the subagent routine turn", () =>
    fakeEntries().find((item) => item.event === "prompt" && item.scenario === SUBAGENT_MARK),
  );
  const subagentTask = routineThread(agent.id, subagentRoutine.id, "Done.");
  const subagentStatus = () =>
    agents
      .readTask(agent.id, subagentTask.taskId)
      .messages.flatMap((message) => message.subagents ?? [])
      .find((subagent) => subagent.title === "Check the logs")?.status;
  await waitFor("Hermes to start its routine subagent", () => subagentStatus() === "running");
  report.subagentSessionOpenWhileWorking =
    mailbox.getDelivery(subagentRun.deliveryId)?.delivery.status === "running" &&
    !sessionClosed(subagentTurn.sessionId);
  pass(
    "A Hermes routine can delegate within its own session",
    subagentTurn.sessionId !== mainBefore &&
      fakeEntries().some((entry) => entry.event === "session/new" && entry.sessionId === subagentTurn.sessionId),
  );
  await rm(subagentHold);
  await settled(subagentRun.deliveryId, "subagent routine run");
  await waitFor("the subagent routine session to close", () => sessionClosed(subagentTurn.sessionId));
  pass(
    "A Hermes routine session stays open until its subagent finishes",
    report.subagentSessionOpenWhileWorking && subagentStatus() === "completed",
  );

  const chatRoutine = agents.createRoutine({
    agentId: agent.id,
    name: "Chat check",
    instruction: "Check the chat and report.",
    active: false,
    timezone: "UTC",
    schedule: { kind: "daily", time: "11:00" },
  });
  const chatRun = await runCauseEffect(agents.testRoutine({ agentId: agent.id, routineId: chatRoutine.id }));
  assert.ok(chatRun.deliveryId, "chat routine: no delivery");
  const chatRunDeliveryId = chatRun.deliveryId;
  await settled(chatRunDeliveryId, "chat routine run");
  const chatRunStatus = await waitFor("the chat routine run to end", () => {
    const status = agents.listRoutineRuns({ agentId: agent.id, routineId: chatRoutine.id })[0]?.status;
    return status && status !== "running" && status !== "queued" ? status : null;
  });
  const chatRunTurnId = mailbox.getDelivery(chatRunDeliveryId)?.delivery.turnId;
  report.chatRoutine = {
    threads: agents.listTasks(agent.id).tasks.filter((task) => task.routineId === chatRoutine.id).length,
    answersInChat: (await runCauseEffect(agents.readConversation(agent.id))).messages.filter(
      (message) =>
        chatRunTurnId !== undefined && message.turnId === chatRunTurnId && message.itemType === "final_answer",
    ).length,
    runStatus: chatRunStatus,
  };
  pass(
    "A routine with no run place answers in the chat and gets no thread",
    report.chatRoutine.threads === 0 && report.chatRoutine.answersInChat === 1 && chatRunStatus === "succeeded",
  );
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  closeReader();
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
