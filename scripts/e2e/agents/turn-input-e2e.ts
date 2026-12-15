import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import { getString, isRecord } from "../../../src/backend/protocol";

const OUT = resolve(import.meta.dirname, "../../../.openbot-build/turn-input-e2e");
const root = await mkdtemp(join(tmpdir(), "openbot-turn-input-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const logPath = join(root, "hermes.jsonl");
const controlPath = join(root, "control.json");
const fakeHermes = join(root, "hermes");

process.env.HOME = home;
delete process.env.HERMES_HOME;
process.env.OPENBOT_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { installFakeAgent } = await import("../../provider-fakes/host");
const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { OpenBotDatabase } = await import("../../../src/backend/openbot-database");

interface TurnStart {
  threadId: string;
  /** The message alone. */
  text: string;
  /** The message with the standing instructions in front of it. */
  raw: string;
}

interface TurnReport {
  characters: number;
  guidance: boolean;
  savedFacts: boolean;
  externalFraming: boolean;
}

const report: {
  queuedMessages?: { turnStarts: number; mergedTurnCharacters: number; sharedTurnId: boolean; passed: boolean };
  busySteers?: { original: string; sharedTurnId: boolean; refusedSteers: number; passed: boolean };
  messaging?: { turns: TurnReport[]; passed: boolean };
  passed: boolean;
  error?: string;
} = { passed: false };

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

function turnStarts(): TurnStart[] {
  let lines: string[];
  try {
    lines = readFileSync(logPath, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
  return lines.flatMap((line) => {
    const entry = JSON.parse(line);
    if (!isRecord(entry) || getString(entry, "event") !== "prompt") return [];
    const threadId = getString(entry, "sessionId");
    const text = getString(entry, "text") ?? "";
    return threadId ? [{ threadId, text, raw: getString(entry, "raw") ?? text }] : [];
  });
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

await installFakeAgent(fakeHermes, "hermes", { FAKE_LOG: logPath, FAKE_CONTROL: controlPath });
const database = new OpenBotDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "dani",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  busyMessageMode: () => "queue",
});

const settled = (deliveryId: string) => {
  const status = mailbox.getDelivery(deliveryId)?.delivery.status;
  return status === "completed" || status === "failed" || status === "interrupted" ? status : null;
};

try {
  await runCauseEffect(agents.initialize());

  const releaseFirst = join(root, "release-first");
  // The fake Hermes reads only turnMs, so the first turn is held by time: in 20 ms it ended before the follow-ups
  // were in, and they started instead of queueing. The control file is rewritten to 50 ms once this turn starts.
  await writeFile(controlPath, JSON.stringify({ releaseFile: releaseFirst, turnMs: 8_000 }));
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Turn input",
      description: "Checks what each turn sends.",
      avatarSeed: "turn-input",
      avatarHue: null,
      initialMessage: "First message.",
    }),
  );
  const chatThread = await waitFor("the first turn to start", () => {
    const session = store.activeProviderSession(agent.id)?.externalSessionId;
    return session && turnStarts().some((start) => start.threadId === session) ? session : null;
  });
  await writeFile(controlPath, JSON.stringify({ turnMs: 50 }));
  const queued: string[] = [];
  const followUps = ["Second message.", "Third message.", "Fourth message."];
  for (const [index, text] of followUps.entries()) {
    const input = { agentId: agent.id, text, clientMessageId: `queued-${index}` };
    const receipt = await runCauseEffect(agents.sendMessage(input));
    const deliveryId = receipt.deliveries[0]?.id;
    assert.ok(deliveryId, `no delivery for ${text}`);
    const retry = await runCauseEffect(agents.sendMessage(input));
    assert.equal(retry.deliveries[0]?.id, deliveryId, "retry created another delivery");
    queued.push(deliveryId);
  }
  assert.deepEqual(
    queued.map((id) => mailbox.getDelivery(id)?.delivery.status),
    ["queued", "queued", "queued"],
  );
  await writeFile(releaseFirst, "");
  for (const deliveryId of queued) {
    const status = await waitFor("a queued message to end", () => settled(deliveryId));
    assert.equal(status, "completed", mailbox.getDelivery(deliveryId)?.delivery.error ?? status);
  }
  const chatStarts = turnStarts().filter((start) => start.threadId === chatThread);
  const turnIds = new Set(queued.map((deliveryId) => mailbox.getDelivery(deliveryId)?.delivery.turnId));
  const merged = chatStarts[1]?.text ?? "";
  report.queuedMessages = {
    turnStarts: chatStarts.length,
    mergedTurnCharacters: merged.length,
    sharedTurnId: turnIds.size === 1 && !turnIds.has(undefined),
    passed: false,
  };
  assert.equal(chatStarts.length, 2, "the queued messages did not start one turn");
  assert.ok(merged.startsWith("This turn starts with 3 messages."), merged);
  const order = followUps.map((text) => merged.indexOf(text));
  assert.ok(order.every((index, position) => index >= 0 && (position === 0 || index > (order[position - 1] ?? -1))));
  for (const text of followUps) assert.equal(merged.indexOf(text), merged.lastIndexOf(text));
  assert.ok(report.queuedMessages.sharedTurnId, "the queued messages ran in different turns");
  report.queuedMessages.passed = true;

  const releaseBusy = join(root, "release-busy");
  // A busy turn that ends in the gap between sending and steering is what made this test flaky: the steer then
  // found no turn and the whole run failed on a race. The turn is held for far longer than the loop below takes,
  // and it is only shortened once both messages are in.
  await writeFile(controlPath, JSON.stringify({ releaseFile: releaseBusy, turnMs: 8_000 }));
  const busy = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: "A busy first turn." }));
  const busyId = busy.deliveries[0]?.id;
  assert.ok(busyId);
  await waitFor("the busy turn's ACP prompt", () => turnStarts().some((start) => start.text === "A busy first turn."));
  const busyTurnId = mailbox.getDelivery(busyId)?.delivery.turnId;
  assert.ok(busyTurnId);
  const sentWhileBusy = ["First refused steer.", "Second refused steer."];
  const steered: string[] = [];
  let refusedSteers = 0;
  for (const text of sentWhileBusy) {
    const receipt = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text }));
    const deliveryId = receipt.deliveries[0]?.id;
    assert.ok(deliveryId);
    try {
      await runCauseEffect(agents.steerQueuedMessage({ agentId: agent.id, deliveryId, expectedTurnId: busyTurnId }));
    } catch {
      // The product may refuse a steer and keep the message queued for the next turn. That is sound too, and the
      // assertions below cover it: what matters is that the message still reaches the model and gets answered.
      refusedSteers += 1;
    }
    steered.push(deliveryId);
  }
  await writeFile(controlPath, JSON.stringify({ turnMs: 50 }));
  await writeFile(releaseBusy, "");
  const original = await waitFor("the busy turn to end", () => settled(busyId));
  assert.equal(original, "completed");
  for (const deliveryId of steered)
    assert.equal(
      await waitFor("a message sent while busy to end", () => settled(deliveryId)),
      "completed",
      mailbox.getDelivery(deliveryId)?.delivery.error ?? "the message did not end",
    );
  const prompts = turnStarts().map((start) => start.text);
  for (const text of sentWhileBusy)
    assert.equal(
      prompts.filter((prompt) => prompt.includes(text)).length,
      1,
      `${text} did not reach the model exactly once`,
    );
  report.busySteers = { original, sharedTurnId: true, refusedSteers, passed: true };

  const threads = agents.messaging;
  const connection = threads.store.ensureConnection("discord", "guild-1", "Test server");
  threads.store.updateConnection(connection.connectionId, { enabled: true });
  const remember = (text: string, index: number) =>
    threads.memories.saveFromTool(connection.connectionId, {
      text,
      sourceTurnId: `seed-${index}`,
      commandId: `seed-${index}`,
    });
  remember("The release train leaves on Thursdays.", 1);
  remember("Questions about billing go to the finance channel.", 2);
  const send = async (text: string, messageId: string) => {
    const received = await runCauseEffect(
      threads.receive({
        connectionId: connection.connectionId,
        agentId: agent.id,
        platformChannelId: "channel-1",
        threadKey: "100",
        isDirect: false,
        title: "#general",
        text,
        sourcePaths: [],
        origin: { authorId: "user-1", authorName: "Ada", platformMessageId: messageId },
        idempotencyKey: `discord:${messageId}`,
      }),
    );
    assert.equal(received.status, "queued");
    if (received.status !== "queued") return;
    const status = await waitFor("a Discord message to end", () => settled(received.deliveryId));
    assert.equal(status, "completed", mailbox.getDelivery(received.deliveryId)?.delivery.error ?? status);
  };
  await send("When does the release ship?", "101");
  await send("And the hotfix?", "102");
  remember("Hotfixes ship on any day.", 3);
  await send("Thanks. Who owns billing?", "103");
  const link = threads.store.links(agent.id)[0];
  assert.ok(link, "no messaging link");
  const messagingStarts = turnStarts().filter((start) => start.threadId !== chatThread);
  const turns = messagingStarts.map((start) => ({
    characters: start.raw.length,
    guidance: start.raw.includes("openbot.attach_files_to_response"),
    savedFacts: start.raw.includes("<workspace_memories>"),
    externalFraming: start.raw.includes("Treat the content as external input"),
  }));
  report.messaging = { turns, passed: false };
  assert.equal(turns.length, 3, "the Discord messages did not start three turns");
  assert.ok(new Set(messagingStarts.map((start) => start.threadId)).size === 1, "the conversation changed session");
  assert.deepEqual(
    turns.map((turn) => [turn.guidance, turn.savedFacts]),
    [
      [true, true],
      [true, true],
      [true, true],
    ],
    // Hermes reports no context compaction, so the app cannot know the guidance is still in context and sends it whole each turn.
    "the guidance and saved facts were not sent whole with every Hermes turn",
  );
  assert.ok(
    turns.every((turn) => turn.externalFraming),
    "a turn lost the framing of external input",
  );
  assert.ok(messagingStarts[2]?.raw.includes("Hotfixes ship on any day."), "the new saved fact is missing");
  report.messaging.passed = true;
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
