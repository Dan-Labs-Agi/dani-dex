import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/pinned-message-agent-tool-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-pin-tool-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const fakeHermes = join(root, "hermes");
const fakeLog = join(root, "hermes.jsonl");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

const CALL_MARK = "PIN-CALL";
const PERSON = { id: "local", name: "Alex" };
const DECISION = "We decided: ship on Friday.";
const QUOTE = "ship on Friday";

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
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

interface ToolLog {
  turnId: string;
  result: { success: boolean; contentItems: { type: string; text: string }[] } | null;
  error: unknown;
}

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

function toolLogs(): ToolLog[] {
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

const report: {
  calls: { name: string; success: boolean; text: string }[];
  checks: { name: string; passed: boolean }[];
  passed: boolean;
  error?: string;
} = { calls: [], checks: [], passed: false };

function pass(name: string, condition: boolean, detail?: string) {
  report.checks.push({ name, passed: condition });
  assert.ok(condition, detail ? `${name}: ${detail}` : name);
}

const { installFakeAgent } = await import("../../provider-fakes/host");
await installFakeAgent(fakeHermes, "hermes", { FAKE_LOG: fakeLog, FAKE_CALL_MARK: CALL_MARK });
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "dani",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  timezone: () => "UTC",
});

function idle(agentId: string) {
  return waitFor(
    "the turns to end",
    () =>
      agents
        .listQueue(agentId)
        .deliveries.every((delivery) => !["queued", "starting", "running"].includes(delivery.status)) &&
      agents.listTasks(agentId).tasks.every((task) => task.state !== "running" && task.state !== "queued"),
  );
}

const callText = (args: { quote?: string; pinned?: boolean }) =>
  `${CALL_MARK} <<ARGS${JSON.stringify({ __tool: "pin_message", ...args })}ARGS>>`;

async function say(agentId: string, text: string) {
  await runCauseEffect(agents.sendMessage({ agentId, text }, PERSON));
  await idle(agentId);
}

async function call(name: string, agentId: string, text: string, where: "chat" | "new-thread" = "chat") {
  const before = toolLogs().length;
  if (where === "chat") await runCauseEffect(agents.sendMessage({ agentId, text }, PERSON));
  else await runCauseEffect(agents.startTask({ agentId, text }, PERSON));
  const entry = await waitFor(`${name} tool result`, () => toolLogs()[before]);
  await idle(agentId);
  const result = {
    success: entry.result?.success === true,
    text: entry.result?.contentItems.map((item) => item.text).join("\n") ?? JSON.stringify(entry.error),
  };
  report.calls.push({ name, ...result });
  return result;
}

const pins = (agentId: string) => agents.listPinnedMessages(agentId).pins;

try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Planner",
      description: "Planner keeps the plan.",
      avatarSeed: "planner",
      avatarHue: null,
      initialMessage: "Hello.",
    }),
  );
  await idle(agent.id);
  await say(agent.id, DECISION);

  const pinned = await call("pin by quote", agent.id, `Pin the message "${QUOTE}". ${callText({ quote: QUOTE })}`);
  const decision = pins(agent.id).find((pin) => pin.text === DECISION);
  pass(
    "A quote pins the message that it names in the agent's own chat",
    pinned.success && decision?.pinnedBy.kind === "agent" && decision.taskId === null && pins(agent.id).length === 1,
    `${pinned.text} ${JSON.stringify(pins(agent.id))}`,
  );
  assert.ok(decision);

  await say(agent.id, `Reminder: ${QUOTE} stays the plan.`);
  const unpinned = await call(
    "unpin by quote",
    agent.id,
    `Unpin "${QUOTE}". ${callText({ quote: QUOTE, pinned: false })}`,
  );
  pass(
    "An unpin by quote removes the pin under a newer unpinned copy",
    unpinned.success && pins(agent.id).length === 0,
    `${unpinned.text} ${JSON.stringify(pins(agent.id))}`,
  );

  const missing = await call("quote only in the request", agent.id, `Pin "zebra". ${callText({ quote: "zebra" })}`);
  pass(
    "A quote that only the request contains pins nothing",
    !missing.success && pins(agent.id).length === 0,
    missing.text,
  );

  const current = await call("pin the request", agent.id, `Pin this message. ${callText({})}`);
  pass(
    "With no quote, the agent pins the current user message",
    current.success && pins(agent.id).some((pin) => pin.text.startsWith("Pin this message.") && pin.author === "user"),
    `${current.text} ${JSON.stringify(pins(agent.id))}`,
  );

  await Effect.runPromise(
    agents.setMessagePinned(
      { agentId: agent.id, messageId: decision.messageId, pinned: true },
      { kind: "person", sender: null },
    ),
  );
  const personPin = await call(
    "unpin a person's pin",
    agent.id,
    `Unpin "We decided". ${callText({ quote: "We decided", pinned: false })}`,
  );
  pass(
    "The agent cannot unpin a person's pin",
    !personPin.success &&
      personPin.text.includes("A person pinned") &&
      pins(agent.id).some((pin) => pin.messageId === decision.messageId && pin.pinnedBy.kind === "person"),
    personPin.text,
  );

  const inThread = await call("pin in a side thread", agent.id, `Thread note. ${callText({})}`, "new-thread");
  const task = agents.listTasks(agent.id).tasks.find((candidate) => candidate.origin !== "agent");
  pass(
    "The agent pins in a side thread, and the pin names that thread",
    inThread.success &&
      task !== undefined &&
      pins(agent.id).some((pin) => pin.taskId === task.id && pin.text.startsWith("Thread note.")),
    `${inThread.text} ${JSON.stringify(pins(agent.id))}`,
  );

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
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
