// Runs real turns through `AgentService` with a fake Hermes, and reads the turn records from the disk:
// what a record holds, that it holds no secret, and that it goes when its message, chat, task or agent goes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, type ChannelCommand } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { RunRecord } from "../../../src/backend/agent/harness-improvement/types";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/turn-runs-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-turn-runs-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const runsRoot = join(userData, "harness-runs");
const fakeHermes = join(root, "hermes");
const PERSON = { id: "local-user", name: "Owner" };
const SECRET = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { TurnRuns } = await import("../../../src/backend/agent/harness-improvement/turn-capture");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { installFakeAgent } = await import("../../provider-fakes/host");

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

const report: { checks: string[]; passed: boolean; error?: string } = { checks: [], passed: false };

async function check(name: string, run: () => Promise<void>) {
  await run();
  report.checks.push(name);
}

async function waitFor<T>(label: string, read: () => T | null | undefined | false): Promise<T> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

function files(folder = runsRoot): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"));
}

function records(): RunRecord[] {
  const folder = join(runsRoot, "runs");
  if (!existsSync(folder)) return [];
  return readdirSync(folder).map((name): RunRecord => JSON.parse(readFileSync(join(folder, name), "utf8")));
}

const recordOf = (text: string) => records().find((record) => record.taskText.includes(text));
const onDisk = (text: string) => files().some((content) => content.includes(text));

await installFakeAgent(fakeHermes, "hermes", {
  FAKE_LOG: join(root, "hermes.jsonl"),
  FAKE_PLANNER: resolve(import.meta.dirname, "../../provider-fakes/memory-review-planner.ts"),
  FAKE_MODELS: "dani/auto",
  FAKE_REPLY_MS: "5",
});

function open(enabled: boolean) {
  const database = new DaniDexDatabase(userData);
  const store = new AgentStore(userData, home, database);
  const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
  const service = new AgentService({
    store,
    mailbox,
    browser,
    preferredProvider: "dani",
    turnRuns: new TurnRuns(runsRoot, enabled),
    offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  });
  return { database, mailbox, service };
}
let { database, mailbox, service } = open(true);

async function createAgent(name: string) {
  const agent = await runCauseEffect(
    service.createAgent({
      name,
      description: "Checks the turn records.",
      avatarSeed: name.toLowerCase(),
      avatarHue: null,
      initialMessage: "Hello.",
    }),
  );
  await waitFor(`${name}'s first turn`, () =>
    service.listQueue(agent.id).deliveries.every((delivery) => delivery.status === "completed"),
  );
  return agent.id;
}

async function send(agentId: string, text: string) {
  const receipt = await runCauseEffect(service.sendMessage({ agentId, text, attachmentDraftIds: [] }));
  const deliveryId = receipt.deliveries[0]?.id;
  assert.ok(deliveryId, "The message has a delivery.");
  await waitFor(`"${text}" to end`, () => mailbox.getDelivery(deliveryId)?.delivery.status === "completed");
}

const work = (label: string) => `${label} <<RUNls ${label.toLowerCase()}RUN>>`;

try {
  await runCauseEffect(service.initialize());
  const agent = await createAgent("Recorder");

  await check("a finished turn is saved with its request, its steps and its answer", async () => {
    await send(agent, work("Alpha"));
    const record = await waitFor("the record", () => recordOf("Alpha"));
    assert.equal(record.agentId, agent);
    assert.ok(record.threadId, "The record names its thread.");
    assert.equal(record.finalAnswer, "Done.");
    assert.equal(record.status, "success");
    const step = record.steps.find((entry) => entry.kind === "tool");
    assert.equal(step?.tool, "shell");
    assert.deepEqual(step.args, { command: "ls alpha" });
  });

  await check("a failed step makes the record a failure and keeps the error", async () => {
    const failed = JSON.stringify([{ tool: "deploy_worker", fails: "The migration is not applied." }]);
    await send(agent, `Beta <<CALLS${failed}CALLS>>`);
    const record = await waitFor("the failed record", () => recordOf("Beta"));
    assert.equal(record.status, "failure");
    assert.ok(record.steps.some((step) => !step.ok && step.errorText?.includes("The migration is not applied.")));
  });

  await check("no file of the records holds a secret", async () => {
    await send(agent, `Gamma ${SECRET} <<RUNdeploy --token ${SECRET}RUN>>`);
    await waitFor("the record", () => recordOf("Gamma"));
    assert.ok(!onDisk(SECRET), "The secret is masked in every file.");
  });

  await check("deleting a message deletes the record of its turn only", async () => {
    const chat = await runCauseEffect(service.readConversation(agent));
    const message = chat.messages.find((entry) => entry.text.includes("Alpha"));
    assert.ok(message, "The chat holds the message.");
    await Effect.runPromise(
      service.deleteConversationMessage({ agentId: agent, messageId: message.id }, { memberId: null, deleteAny: true }),
    );
    assert.ok(!onDisk("Alpha"), "The record and its index line are gone.");
    assert.ok(onDisk("Beta"), "The other records stay.");
  });

  await check("deleting a side thread deletes its records only", async () => {
    const task = await runCauseEffect(service.startTask({ agentId: agent, text: work("Delta") }));
    await waitFor("the thread's record", () => recordOf("Delta"));
    await waitFor("the thread to be idle", () => !mailbox.taskBusy(agent, task.id));
    await runCauseEffect(service.deleteTask({ agentId: agent, taskId: task.id }));
    assert.ok(!onDisk("Delta"), "The thread's record is gone.");
    assert.ok(onDisk("Beta"), "The records of the chat stay.");
  });

  await check("deleting a channel deletes the records of its turns only", async () => {
    const channelId = randomUUID();
    const draft = {
      name: "checks",
      title: "",
      instructions: "",
      members: [{ agentId: agent }],
      leadAgentId: agent,
    };
    const command = (input: ChannelCommand) => runCauseEffect(service.channels.command(input, PERSON));
    await command({ type: "save", operationId: randomUUID(), channelId, draft });
    await command({
      type: "send",
      operationId: randomUUID(),
      channelId,
      text: work("Theta"),
      recipientAgentId: agent,
      replyToMessageId: null,
      attachmentDraftIds: [],
    });
    await waitFor("the channel's record", () => recordOf("Theta"));
    await waitFor("the channel to be idle", () =>
      service.channels.store.tasks(channelId).every((task) => !["queued", "running", "waiting"].includes(task.state)),
    );
    await runCauseEffect(service.deleteChannel(channelId));
    assert.ok(!onDisk("Theta"), "The channel's record is gone.");
    assert.ok(onDisk("Beta"), "The records of the chat stay.");
  });

  await check("deleting the history of an agent deletes its records, not those of another agent", async () => {
    const other = await createAgent("Neighbour");
    await send(other, work("Epsilon"));
    await waitFor("the other agent's record", () => recordOf("Epsilon"));
    await runCauseEffect(service.deleteAgentHistory(agent));
    assert.ok(!onDisk("Beta") && !onDisk("Gamma"), "The agent's records are gone.");
    assert.ok(onDisk("Epsilon"), "The other agent's record stays.");
    await runCauseEffect(service.deleteAgent(other));
    assert.ok(!onDisk("Epsilon"), "Deleting the agent deletes its records.");
  });

  await check("switched off, no turn is saved, and a delete still removes older records", async () => {
    await send(agent, work("Zeta"));
    await waitFor("the record", () => recordOf("Zeta"));
    await runCauseEffect(service.stop());
    database.close();
    ({ database, mailbox, service } = open(false));
    await runCauseEffect(service.initialize());
    await send(agent, work("Eta"));
    assert.ok(!onDisk("Eta"), "No record is written.");
    await runCauseEffect(service.deleteAgentHistory(agent));
    assert.ok(!onDisk("Zeta"), "The older record is gone.");
  });

  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(service.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  for (const name of report.checks) process.stdout.write(`PASS ${name}\n`);
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
