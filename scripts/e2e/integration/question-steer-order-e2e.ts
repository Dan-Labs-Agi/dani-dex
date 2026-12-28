import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/question-steer-order-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-question-steer-order-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const fakeHermes = join(root, "hermes");
const fakeLog = join(root, "hermes.jsonl");
const CALL_MARK = "ASK-PET";
const QUESTION = "Which pet do you like?";
const MESSAGE = "Please list three launch risks.";
const ANSWER = "Here are three launch risks.";
const SHOWN_ORDER = [`Question: ${QUESTION}`, MESSAGE, ANSWER];

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { installFakeAgent, readJsonl } = await import("../../provider-fakes/host");
const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

type FakeEvent =
  | { event: "question"; sessionId: string }
  | { event: "steer"; sessionId: string; blocks: string[] }
  | {
      event?: undefined;
      tool: string;
      result: { success: boolean; contentItems: { text: string }[] } | null;
      error: unknown;
    };

const report: {
  hermesEvents?: FakeEvent[];
  questionTurnId?: string;
  messageTurnId?: string | null;
  shownLive?: string[];
  shownStored?: string[];
  passed: boolean;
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

async function waitFor<T>(
  label: string,
  read: () => Promise<T | null | undefined | false> | T | null | undefined | false,
  timeoutMs = 20_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

await installFakeAgent(fakeHermes, "hermes", {
  FAKE_LOG: fakeLog,
  FAKE_CALL_MARK: CALL_MARK,
  FAKE_STEER_REPLY: ANSWER,
});
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "dani",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  busyMessageMode: () => "steer",
});
const checked = (text: string) => SHOWN_ORDER.find((shown) => text.startsWith(shown));
try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Question steer",
      description: "Checks a message sent while a question waits.",
      avatarSeed: "question-steer",
      avatarHue: null,
      initialMessage: "Start.",
      provider: "dani",
    }),
  );
  const threadId = store.list().find((item) => item.id === agent.id)?.threadId;
  assert.ok(threadId, "The agent has a chat thread.");
  const live = () => runCauseEffect(agents.readConversation(agent.id));
  const idle = async () =>
    !(await live()).activeTurnId &&
    !agents
      .listQueue(agent.id)
      .deliveries.some((delivery) => ["queued", "starting", "running"].includes(delivery.status));
  await waitFor("the first turn to end", idle);

  const ask = {
    __tool: "ask_user",
    questions: [{ question: QUESTION, header: "Pet", options: [{ label: "Cat" }, { label: "Dog" }] }],
  };
  await runCauseEffect(
    agents.sendMessage({ agentId: agent.id, text: `${CALL_MARK} <<ARGS${JSON.stringify(ask)}ARGS>>` }),
  );
  const question = await waitFor("the open question card", async () => {
    const conversation = await live();
    return conversation.messages.find(
      (message) =>
        message.turnId === conversation.activeTurnId &&
        message.questionPrompt?.resolution === null &&
        message.questionPrompt.questions[0]?.question === QUESTION,
    );
  });
  const questionTurnId = question.turnId;
  assert.ok(questionTurnId, "The question belongs to an active turn.");
  report.questionTurnId = questionTurnId;

  const receipt = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: MESSAGE }));
  const deliveryId = receipt.deliveries[0]?.id;
  assert.ok(deliveryId, "The message has a delivery.");
  await waitFor(
    "the answer and the end of all turns",
    async () => (await live()).messages.some((message) => message.text === ANSWER) && (await idle()),
  );

  report.hermesEvents = await readJsonl<FakeEvent>(fakeLog);
  const [asked] = report.hermesEvents;
  assert.ok(asked?.event === "question", "Hermes asks the question first.");
  const [, ...followUp] = report.hermesEvents;
  assert.equal(followUp.length, 2, "Hermes receives one steer and one question result.");
  const steer = followUp.find((entry) => entry.event === "steer");
  assert.ok(steer, "Hermes receives a steer.");
  assert.equal(steer.sessionId, asked.sessionId, "The steer reaches the still-open ACP prompt's session.");
  assert.ok(steer.blocks[0]?.startsWith("<openbot_steer>"), "Hermes receives a steer, not a replacement prompt.");
  assert.equal(steer.blocks.at(-1), MESSAGE, "The steer carries the user's message as written.");
  const toolResult = followUp.find((entry) => entry.event === undefined);
  assert.equal(toolResult?.tool, "ask_user");
  assert.equal(toolResult.result?.success, true, "Hermes gets a successful question result.");
  assert.equal(JSON.parse(toolResult.result.contentItems[0]?.text ?? "{}").status, "skipped");

  const conversation = await live();
  assert.equal(
    conversation.messages.find((message) => message.id === question.id)?.questionPrompt?.resolution?.status,
    "cancelled",
    "The follow-up closes the question without selecting an answer.",
  );
  report.messageTurnId = conversation.messages.find((message) => message.id === deliveryId)?.turnId ?? null;
  assert.equal(report.messageTurnId, questionTurnId, "The message stays in the turn that read it.");
  assert.equal(conversation.messages.find((message) => message.text === ANSWER)?.turnId, questionTurnId);
  report.shownLive = conversation.messages.flatMap((message) => checked(message.text) ?? []);
  assert.deepEqual(report.shownLive, SHOWN_ORDER, "The live chat shows the message under the question.");
  report.shownStored = database
    .readConversationPage(agent.id, threadId, { type: "latest" }, 100)
    .messages.flatMap((message) => checked(message.text) ?? []);
  assert.deepEqual(report.shownStored, SHOWN_ORDER, "The stored page shows the message under the question.");
  report.passed = true;
} catch (error) {
  report.hermesEvents ??= await readJsonl<FakeEvent>(fakeLog);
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
