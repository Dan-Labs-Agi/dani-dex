import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import type { HermesStep } from "../../provider-fakes/agents/hermes-script";
import { installFakeAgent } from "../../provider-fakes/host";
import { assertOnlyGrows, ChatWindow } from "./live-answer-window";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/dani-live-answer-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-dani-live-answer-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const gatesDir = join(root, "gates");
const scriptsPath = join(root, "scripts.json");
const fakeHermes = join(root, "hermes");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_HERMES_ROOT = join(home, "hermes-root");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });
mkdirSync(gatesDir, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

const COPY_TEXT = "Here is the full answer for you.";
const NOTE_TEXT = "Done.\n\nThe quota is low.";
const BUILD_TEXT = "The build passed on all three targets.";
const REWRITTEN_TEXT = `Note: ${BUILD_TEXT}`;
const WORKING_TEXT = "I will look at the files.";
const REPORT_TEXT = "The report is ready.";

const scripts: Readonly<Record<string, readonly HermesStep[]>> = {
  copy: [{ say: "Here is the full " }, { say: "answer for you." }, { gate: "copy" }, { say: `\n\n${COPY_TEXT}` }],
  short: [{ say: "All " }, { say: "good." }, { gate: "short" }, { say: "\n\nAll good." }],
  note: [{ say: "Done." }, { gate: "note" }, { say: `\n\n${NOTE_TEXT}` }],
  rewrite: [
    { say: "The build passed on " },
    { say: "all three targets." },
    { gate: "rewrite" },
    { say: REWRITTEN_TEXT },
  ],
  tool: [
    { say: "I will look " },
    { gate: "tool-text" },
    { say: "at the files." },
    { tool: "read_file" },
    { gate: "tool-end" },
    { say: "There is " },
    { gate: "tool-answer" },
    { say: "one file." },
  ],
  again: [{ say: REPORT_TEXT }, { tool: "write_file" }, { gate: "again" }, { say: REPORT_TEXT }],
  earlier: [
    { say: "Done." },
    { tool: "write_file" },
    { say: "I will check it." },
    { tool: "read_file" },
    { gate: "earlier" },
    { say: "Done." },
  ],
  update: [
    { say: "Not " },
    { say: "yet." },
    { say: "\n\nNot yet." },
    { tool: "read_file" },
    { gate: "update" },
    { say: "Now it is." },
  ],
  marker: [{ say: "[[no-" }, { plan: "The marker is sent." }, { gate: "marker" }, { say: "update]]" }],
  failure: [
    { say: "The model call failed.\n\nProvider said: HTTP 422: custom:dani-free-auto refused this request" },
    { plan: "The failure text is sent." },
    { gate: "failure" },
    { fail: "format_error" },
  ],
  stop: [{ say: "The long answer starts" }, { gate: "stop" }],
  channel: [{ say: "Channel answer " }, { gate: "channel" }, { say: "is complete." }],
};

const report: { checks: Record<string, readonly string[]>; passed: boolean; error?: string } = {
  checks: {},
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

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

const openGate = (name: string) => writeFileSync(join(gatesDir, `${name}.go`), "");

writeFileSync(scriptsPath, JSON.stringify(scripts));
await installFakeAgent(fakeHermes, "hermes-script", { FAKE_SCRIPTS: scriptsPath, FAKE_GATES: gatesDir });
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "dani",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
});

try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Live",
      description: "Checks the live answers of a Dani agent.",
      avatarSeed: "live",
      avatarHue: null,
      initialMessage: "First message.",
      provider: "dani",
    }),
  );
  const window = new ChatWindow(agent.id);
  agents.on("event", (event) => window.apply(event));
  const idle = () =>
    agents
      .listQueue(agent.id)
      .deliveries.every((delivery) => ["completed", "failed", "interrupted", "cancelled"].includes(delivery.status));
  await waitFor("the first turn to end", () => agents.listQueue(agent.id).deliveries.length > 0 && idle());
  const threadId = store.list().find((item) => item.id === agent.id)?.threadId;
  assert.ok(threadId, "The agent has a chat thread.");

  const send = (scenario: string) =>
    runCauseEffect(agents.sendMessage({ agentId: agent.id, text: `Please run:${scenario}` }));
  const live = async (text: string) => {
    const message = await waitFor(`the window to show "${text}"`, () => window.find(text));
    assert.equal(message.status, "streaming", `"${text}" shows while the turn runs.`);
    assert.notEqual(message.itemType, "commentary", `"${text}" shows as an answer.`);
    return message;
  };
  const ended = async (text: string) => {
    const message = await waitFor(`the answer "${text}"`, () => {
      const found = window.find(text);
      return found?.status === "completed" && found.itemType !== "commentary" && idle() ? found : null;
    });
    assertOnlyGrows(text, window.texts.get(message.id) ?? []);
    return message;
  };
  const shownTexts = () => [...window.texts.values()].flat();
  const shortUpdate = (text: string) =>
    waitFor(`the short update "${text}"`, () => {
      const found = window.find(text);
      return found?.itemType === "commentary" ? found : null;
    });
  const isText = (message: { itemType?: string | undefined; text: string }) =>
    ["agentMessage", "final_answer", "commentary"].includes(message.itemType ?? "agentMessage") &&
    message.text.trim() !== "";
  const turnTexts = (turnId: string | undefined) =>
    [...window.messages.values()]
      .filter((message) => message.turnId === turnId && isText(message))
      .map((message) => message.text);
  const storedTexts = (turnId: string | undefined) =>
    database
      .readConversation(agent.id, threadId)
      .messages.filter((message) => message.turnId === turnId && message.author === "assistant" && isText(message))
      .map((message) => message.text);
  const neverTwice = (text: string) => {
    assert.equal(window.mostCopies(text), 1, `"${text}" never shows two times at the same moment.`);
  };

  await send("copy");
  const copyStart = await live(COPY_TEXT);
  openGate("copy");
  const copied = await ended(COPY_TEXT);
  assert.equal(copied.id, copyStart.id, "The live answer and the complete answer are one message.");
  assert.deepEqual(turnTexts(copied.turnId), [COPY_TEXT], "An answer that is sent again shows one time.");
  assert.deepEqual(storedTexts(copied.turnId), [COPY_TEXT], "The chat keeps the answer one time.");
  neverTwice(COPY_TEXT);
  report.checks.copy = window.texts.get(copied.id) ?? [];

  await send("short");
  await live("All good.");
  openGate("short");
  const short = await ended("All good.");
  assert.deepEqual(turnTexts(short.turnId), ["All good."], "A short answer that is sent again shows one time.");
  neverTwice("All good.");
  report.checks.short = window.texts.get(short.id) ?? [];

  await send("note");
  await live("Done.");
  openGate("note");
  const noted = await ended(NOTE_TEXT);
  assert.deepEqual(turnTexts(noted.turnId), [NOTE_TEXT], "A copy with a note adds only the note.");
  neverTwice("Done.");
  report.checks.note = window.texts.get(noted.id) ?? [];

  await send("tool");
  const early = await live("I will look ");
  openGate("tool-text");
  const update = await shortUpdate(WORKING_TEXT);
  assert.equal(update.id, early.id, "The text that a person saw becomes the short update.");
  openGate("tool-end");
  const partial = await live("There is ");
  assert.notEqual(partial.id, update.id, "The answer after a tool call is a new message.");
  openGate("tool-answer");
  const answer = await ended("There is one file.");
  assert.equal(answer.id, partial.id, "The live answer and the complete answer are one message.");
  assert.deepEqual(turnTexts(answer.turnId), [WORKING_TEXT, "There is one file."], "Each text shows one time.");
  assertOnlyGrows("tool update", window.texts.get(update.id) ?? []);
  report.checks.tool = turnTexts(answer.turnId);

  await send("again");
  const before = await shortUpdate(REPORT_TEXT);
  openGate("again");
  const repeated = await ended(REPORT_TEXT);
  assert.equal(repeated.id, before.id, "The short update becomes the answer.");
  assert.deepEqual(turnTexts(repeated.turnId), [REPORT_TEXT], "The text before a tool call shows one time.");
  assert.deepEqual(storedTexts(repeated.turnId), [REPORT_TEXT], "The chat keeps the text one time.");
  neverTwice(REPORT_TEXT);
  report.checks.again = turnTexts(repeated.turnId);

  await send("earlier");
  await shortUpdate("I will check it.");
  openGate("earlier");
  const later = await ended("Done.");
  assert.deepEqual(
    turnTexts(later.turnId),
    ["Done.", "I will check it.", "Done."],
    "An answer that repeats an earlier short update stays a message of its own.",
  );
  report.checks.earlier = turnTexts(later.turnId);

  await send("update");
  await shortUpdate("Not yet.");
  openGate("update");
  const afterUpdate = await ended("Now it is.");
  assert.deepEqual(turnTexts(afterUpdate.turnId), ["Not yet.", "Now it is."], "Each text shows one time.");
  neverTwice("Not yet.");
  report.checks.update = turnTexts(afterUpdate.turnId);

  await send("stop");
  const stopped = await live("The long answer starts");
  assert.ok(stopped.turnId, "The live answer has a turn.");
  await runCauseEffect(agents.interrupt(agent.id, stopped.turnId));
  await waitFor("the stopped turn to end", () => idle() && window.messages.get(stopped.id)?.status !== "streaming");
  assert.deepEqual(turnTexts(stopped.turnId), ["The long answer starts"], "The text stays after Stop.");
  report.checks.stop = turnTexts(stopped.turnId);
  assert.deepEqual(window.vanished, [], "No text that a person saw goes away.");

  await send("rewrite");
  const plain = await live(BUILD_TEXT);
  openGate("rewrite");
  const rewritten = await waitFor("the rewritten answer", () => {
    const found = window.find(REWRITTEN_TEXT);
    return found?.status === "completed" && idle() ? found : null;
  });
  assert.equal(rewritten.id, plain.id, "The live answer and the rewritten answer are one message.");
  assert.deepEqual(turnTexts(rewritten.turnId), [REWRITTEN_TEXT], "A rewritten answer takes the place of the first.");
  assert.deepEqual(storedTexts(rewritten.turnId), [REWRITTEN_TEXT], "The chat keeps only the rewritten answer.");
  neverTwice(BUILD_TEXT);
  report.checks.rewrite = window.texts.get(rewritten.id) ?? [];

  await send("marker");
  await waitFor("the update after the marker", () => shownTexts().includes("- [ ] The marker is sent."));
  openGate("marker");
  await waitFor("the marker turn to end", idle);
  assert.ok(!shownTexts().includes("[[no-"), "A part of the no-update marker never shows.");
  report.checks.marker = shownTexts().filter((text) => text.startsWith("[["));

  const person = { id: "local", name: "Alex" };
  const channelId = randomUUID();
  await runCauseEffect(
    agents.channels.command(
      {
        type: "save",
        operationId: randomUUID(),
        channelId,
        draft: {
          name: "channel",
          title: "",
          instructions: "",
          members: [{ agentId: agent.id }],
          leadAgentId: agent.id,
        },
      },
      person,
    ),
  );
  await runCauseEffect(
    agents.channels.command(
      {
        type: "send",
        operationId: randomUUID(),
        channelId,
        text: "Please run:channel",
        recipientAgentId: agent.id,
        replyToMessageId: null,
        attachmentDraftIds: [],
      },
      person,
    ),
  );
  const channelTexts = () =>
    agents.channels.store
      .messages(channelId)
      .filter((entry) => entry.author.kind === "agent")
      .map((entry) => entry.message.text);
  await waitFor("the stored part of the channel answer", () =>
    database.connection
      .prepare("SELECT 1 FROM projection_thread_messages WHERE instr(message_json, ?) > 0 LIMIT 1")
      .get('"text":"Channel answer "'),
  );
  const channelBefore = channelTexts();
  assert.ok(
    channelBefore.every((text) => !text.includes("Channel answer")),
    "The channel does not show a part of the answer.",
  );
  openGate("channel");
  await waitFor("the channel answer", () => channelTexts().includes("Channel answer is complete."));
  assert.equal(
    channelTexts().filter((text) => text.includes("Channel answer")).length,
    1,
    "The channel shows the answer one time.",
  );
  report.checks.channelBefore = channelBefore;
  report.checks.channelAfter = channelTexts();

  await send("failure");
  await waitFor("the update after the failure text", () => shownTexts().includes("- [ ] The failure text is sent."));
  openGate("failure");
  const failure = await waitFor("the failure text", () =>
    shownTexts().find((text) => text.startsWith("Dani could not answer this request.")),
  );
  await waitFor("the failed turn to end", idle);
  assert.ok(
    shownTexts().every((text) => !text.includes("custom:dani-free-auto")),
    "The raw failure text of the provider never shows.",
  );
  report.checks.failure = [failure];
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.passed) process.exitCode = 1;
}
