import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AgentSummary } from "@dani-dex/contracts/ipc";
import { Deferred, Effect } from "effect";
import { ChannelImages } from "../../../src/backend/channels/channel-images";
import { ChannelService } from "../../../src/backend/channels/channel-service";
import { DaniDexDatabase } from "../../../src/backend/dani-dex-database";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { MailboxStore } from "../../../src/backend/stores/mailbox-store";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/channel-routing-e2e");
const CHANNEL = "channel-routing";
const OWNER = { id: "member-e2e", name: "Owner" };
const WAIT_MS = 5_000;
const ROUTING_START = "Select the channel members";

const agent = (id: string, name: string): AgentSummary => ({
  id,
  name,
  title: "",
  description: `${name} work.`,
  notifications: false,
  provider: "hermes",
  model: "dani",
  reasoningEffort: "medium",
  threadId: null,
  workspacePath: join(tmpdir(), id),
  preview: "",
  updatedAt: null,
  avatarSeed: id,
  avatarHue: null,
  avatarUrl: null,
});
const agents = [agent("chief", "Chief"), agent("sales", "Sales"), agent("growth", "Growth"), agent("ops", "Ops")];

const report: { checks: string[]; passed: boolean; failure?: string } = { checks: [], passed: false };
const directory = await mkdtemp(join(tmpdir(), "dani-dex-channel-routing-"));
const database = new DaniDexDatabase(directory);
let asked = 0;
let answer: Effect.Effect<string> = Effect.succeed('{"agentId":"m1"}');
let channels: ChannelService | null = null;
const waiting: Deferred.Deferred<string>[] = [];
const hold = () => {
  const held = Deferred.makeUnsafe<string>();
  waiting.push(held);
  answer = Deferred.await(held);
  return held;
};

async function waitFor<T>(name: string, read: () => T | undefined): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`No ${name} within ${WAIT_MS} ms.`);
    await new Promise((done) => setTimeout(done, 5));
  }
}

let operations = 0;
async function send(service: ChannelService, text: string) {
  await runCauseEffect(
    service.command(
      {
        type: "send",
        operationId: `send-${++operations}`,
        channelId: CHANNEL,
        text,
        recipientAgentId: null,
        replyToMessageId: null,
        attachmentDraftIds: [],
      },
      OWNER,
    ),
  );
}

const ownersOf = (service: ChannelService, text: string) => {
  const tasks = service.store.tasks(CHANNEL).filter((task) => task.instruction === text);
  return tasks.length > 0 && tasks.every((task) => task.ownerAgentId)
    ? tasks.map((task) => task.ownerAgentId).sort()
    : undefined;
};

try {
  await Effect.runPromise(database.initialize());
  const service = new ChannelService(
    database,
    new MailboxStore(directory, join(directory, "shared"), database),
    new ChannelImages(join(directory, "channel-images")),
    {
      agents: () => agents,
      generate: (_lead, prompt) => {
        if (prompt.startsWith(ROUTING_START)) asked += 1;
        return answer;
      },
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: (error) => {
        throw error;
      },
    },
  );
  channels = service;
  await runCauseEffect(
    service.command(
      {
        type: "save",
        operationId: "save",
        channelId: CHANNEL,
        draft: {
          name: "Business",
          title: "",
          instructions: "",
          members: agents.map(({ id }) => ({ agentId: id })),
          leadAgentId: "chief",
        },
      },
      OWNER,
    ),
  );

  const addressed: [string, string[]][] = [
    ["Sales and Growth: one line each.", ["growth", "sales"]],
    ["ops: add one line too.", ["ops"]],
    ["Chief, Sales, Ops: your plans?", ["chief", "ops", "sales"]],
    ["@Growth Sales figures look wrong.", ["growth"]],
  ];
  for (const [text, owners] of addressed) {
    await send(service, text);
    assert.deepEqual(await waitFor(`owner of "${text}"`, () => ownersOf(service, text)), owners);
    assert.equal(asked, 0, `"${text}" names its members, so no model is asked.`);
  }
  report.checks.push("a message that starts with member names asks no model");

  const unnamed = "Sales figures look wrong.";
  await send(service, unnamed);
  assert.deepEqual(await waitFor("the chosen owner", () => ownersOf(service, unnamed)), ["chief"]);
  assert.equal(asked, 1, "A name with no colon is not an address.");
  report.checks.push("a member name with no colon still asks who answers");

  const held = hold();
  asked = 0;
  const first = "What should we do first?";
  await send(service, first);
  await waitFor("the first question", () => (asked === 1 ? true : undefined));
  answer = Effect.succeed('{"agentId":"m3"}');
  const second = "And what comes after that?";
  await send(service, second);
  Deferred.doneUnsafe(held, Effect.succeed('{"agentId":"m2"}'));
  assert.deepEqual(await waitFor("the first owner", () => ownersOf(service, first)), ["sales"]);
  assert.deepEqual(await waitFor("the second owner", () => ownersOf(service, second)), ["growth"]);
  assert.equal(asked, 2, "Each message is asked once.");
  report.checks.push("a new message does not discard the answer for the message before it");

  const open = service.store.tasks(CHANNEL).find((task) => task.instruction === first);
  assert.ok(open);
  const closing = hold();
  asked = 0;
  const third = "Continue that work.";
  await send(service, third);
  await waitFor("the third question", () => (asked === 1 ? true : undefined));
  answer = Effect.succeed('{"agentId":"m4"}');
  for (const type of ["stop", "cancel"] as const)
    await runCauseEffect(
      service.command({ type, operationId: type, channelId: CHANNEL, taskId: open.id, recipientAgentId: null }, OWNER),
    );
  Deferred.doneUnsafe(closing, Effect.succeed(JSON.stringify({ taskId: open.id })));
  assert.deepEqual(await waitFor("the third owner", () => ownersOf(service, third)), ["ops"]);
  assert.equal(asked, 2, "An answer that names work which closed in the meantime is asked again.");
  report.checks.push("an answer that names closed work is asked again");

  report.passed = true;
} catch (error) {
  report.failure = error instanceof Error ? (error.stack ?? error.message) : String(error);
} finally {
  for (const held of waiting) Deferred.doneUnsafe(held, Effect.succeed("{}"));
  if (channels) await Effect.runPromise(channels.stop());
  database.close();
  await rm(directory, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  for (const name of report.checks) process.stdout.write(`PASS ${name}\n`);
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${OUT}/report.json\n`);
  if (report.failure) process.stderr.write(`${report.failure}\n`);
  process.exitCode = report.passed ? 0 : 1;
}
