import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../src/backend/agent/turn-lifecycle";
import type { AppServerNotification } from "../src/backend/protocol";

/**
 * Hermes stability check. Drives the real product path (AgentService -> mailbox ->
 * ACP client -> real Hermes ACP server) against a deterministic local model endpoint
 * whose failure mode is chosen by the prompt text, so each defect shows up as a
 * missing, duplicated, empty or unrecovered turn instead of a guess.
 *
 *   bun scripts/hermes-stability-e2e.ts --scenario baseline --turns 20 --followups 3
 *   bun scripts/hermes-stability-e2e.ts --scenario empty
 *   bun scripts/hermes-stability-e2e.ts --scenario crash
 *   bun scripts/hermes-stability-e2e.ts --scenario hang --wait 200
 */

const OUT = resolve(import.meta.dirname, "../.openbot-build/hermes-stability-e2e");
const root = await mkdtemp(join(tmpdir(), "openbot-hermes-stability-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const hermesHome = join(home, ".hermes");
const wrapper = join(root, "bin", "hermes");
const HERMES_SOURCE = "/tmp/hermes-agent";
const MODEL_HOME = process.env.HERMES_E2E_HOME ?? "/tmp/hhome";

const argv = process.argv.slice(2);
const argValue = (name: string, fallback: number) => {
  const index = argv.indexOf(name);
  return index >= 0 ? Number(argv[index + 1]) : fallback;
};
const argString = (name: string, fallback: string) => {
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1]) : fallback;
};
const SCENARIO = argString("--scenario", "baseline");
const TURNS = argValue("--turns", 20);
const FOLLOWUPS = argValue("--followups", 3);
const WAIT = argValue("--wait", 200);

process.env.HOME = home;
process.env.OPENBOT_HERMES_PATH = wrapper;
mkdirSync(hermesHome, { recursive: true });
mkdirSync(join(root, "bin"), { recursive: true });

const WRAPPER = `#!/bin/sh
export HERMES_HOME=${JSON.stringify(MODEL_HOME)}
if [ "$1" = "--version" ] || [ "$1" = "-V" ]; then echo "0.22.7"; exit 0; fi
if [ "$1" = "acp" ]; then shift; fi
exec ${JSON.stringify(join(HERMES_SOURCE, ".venv", "bin", "python"))} -m acp_adapter "$@"
`;
writeFileSync(wrapper, WRAPPER, { mode: 0o755 });

const { AgentService } = await import("../src/backend/agent-service");
const { AgentStore } = await import("../src/backend/agent-store");
const { runCauseEffect } = await import("../src/backend/effect-boundary");
const { MailboxStore } = await import("../src/backend/mailbox-store");
const { OpenBotDatabase } = await import("../src/backend/openbot-database");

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

interface Shown {
  id: string;
  author: string;
  text: string;
  turnId: string | null;
}

const report: Record<string, unknown> = { scenario: SCENARIO, passed: false };
const notifications: { method: string; params: unknown }[] = [];
const errors: string[] = [];
const turnStatuses: string[] = [];

const database = new OpenBotDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "hermes",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "hermes"),
  busyMessageMode: () => "queue",
});

agents.on("notification", (notification: AppServerNotification) => {
  notifications.push({ method: notification.method, params: notification.params });
  if (notification.method === "error") errors.push(JSON.stringify(notification.params).slice(0, 400));
  if (notification.method === "turn/completed") {
    const params = notification.params as { turn?: { status?: string } } | undefined;
    turnStatuses.push(params?.turn?.status ?? "unknown");
  }
});

const live = async (agentId: string): Promise<{ messages: Shown[]; activeTurnId: string | null }> => {
  const conversation = await runCauseEffect(agents.readConversation(agentId));
  return {
    messages: conversation.messages.map((message) => ({
      id: message.id,
      author: String(message.author),
      text: message.text ?? "",
      turnId: message.turnId ?? null,
    })),
    activeTurnId: conversation.activeTurnId ?? null,
  };
};

const openDeliveries = (agentId: string) =>
  agents
    .listQueue(agentId)
    .deliveries.filter((delivery) => ["queued", "starting", "running", "steering"].includes(delivery.status));

async function waitFor(label: string, read: () => Promise<boolean>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await read()) return;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 100));
  }
}

const idle = (agentId: string) => async () => {
  const conversation = await live(agentId);
  return !conversation.activeTurnId && openDeliveries(agentId).length === 0;
};

const send = (agentId: string, text: string) =>
  runCauseEffect(agents.sendMessage({ agentId, text, clientMessageId: randomUUID() } as never));

const answerFor = (messages: Shown[], text: string) => {
  const mine = messages.find((message) => message.author === "user" && message.text === text);
  const reply = mine ? messages.find((message) => message.author !== "user" && message.turnId === mine.turnId) : null;
  return { mine, reply, answered: Boolean(reply && reply.text.trim() !== "") };
};

const killHermes = () => {
  const patterns = ["gateway run", "acp_adapter", "bin/hermes"];
  const matched: string[] = [];
  for (const pattern of patterns) {
    try {
      execSync(`pkill -f ${JSON.stringify(pattern)}`, { stdio: "ignore" });
      matched.push(pattern);
    } catch {
      // pkill exits 1 when nothing matched
    }
  }
  return matched;
};

try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Stability check",
      description: "Runs turns.",
      avatarSeed: "hermes-stability",
      avatarHue: null,
      initialMessage: "Starting the stability check.",
      provider: "hermes",
      model: "custom:stub-model",
    } as never),
  );
  await waitFor("the opening turn to finish", idle(agent.id), 240_000);

  if (SCENARIO === "baseline") {
    const sent: string[] = [];
    for (let index = 0; index < TURNS; index += 1) {
      const text = `turn ${index + 1}`;
      sent.push(text);
      await send(agent.id, text);
      await waitFor(`turn ${index + 1} to finish`, idle(agent.id), 240_000);
    }
    const afterTurns = (await live(agent.id)).messages;
    const userTexts = afterTurns.filter((message) => message.author === "user").map((message) => message.text);
    const missing = sent.filter((text) => !userTexts.includes(text));
    const duplicates = sent.filter((text) => userTexts.filter((shown) => shown === text).length > 1);
    const empty = sent.filter((text) => !answerFor(afterTurns, text).answered);

    const followUpSent: string[] = [];
    await send(agent.id, "primary");
    await waitFor("the primary turn to start", async () => (await live(agent.id)).activeTurnId !== null, 60_000);
    for (let index = 1; index <= FOLLOWUPS; index += 1) {
      const text = `follow-up ${index}`;
      followUpSent.push(text);
      await send(agent.id, text);
      await new Promise((done) => setTimeout(done, 400));
    }
    await waitFor("the follow-ups to finish", idle(agent.id), 300_000);
    const afterFollowUps = (await live(agent.id)).messages;
    const followUser = afterFollowUps.filter((message) => message.author === "user").map((message) => message.text);
    const lost = followUpSent.filter((text) => !followUser.includes(text));
    const followDuplicates = followUpSent.filter((text) => followUser.filter((shown) => shown === text).length > 1);
    const unanswered = ["primary", ...followUpSent].filter((text) => !answerFor(afterFollowUps, text).answered);
    report.turns = { requested: TURNS, answered: TURNS - empty.length, missing, duplicates, empty };
    report.followups = {
      sent: ["primary", ...followUpSent],
      lost,
      unanswered,
      duplicates: followDuplicates,
      activeTurnWhenSent: true,
    };
    report.passed =
      missing.length === 0 && duplicates.length === 0 && empty.length === 0 && lost.length === 0 && unanswered.length === 0;
  }

  if (SCENARIO === "diag") {
    const t0 = Date.now();
    await send(agent.id, "diagnostic turn");
    const timeline: Record<string, unknown>[] = [];
    let idleAt: number | null = null;
    for (let second = 0; second <= 45; second += 1) {
      const conversation = await live(agent.id);
      const open = openDeliveries(agent.id).map((delivery) => delivery.status);
      timeline.push({
        second,
        active: conversation.activeTurnId,
        messages: conversation.messages.length,
        open,
        turnStatuses: [...turnStatuses],
        notifications: notifications.length,
      });
      if (!conversation.activeTurnId && open.length === 0) {
        idleAt = Math.round((Date.now() - t0) / 100) / 10;
        break;
      }
      await new Promise((done) => setTimeout(done, 1_000));
    }
    report.diag = {
      idleAfterSeconds: idleAt,
      timeline: timeline.slice(-8),
      methods: notifications.map((notification) => notification.method).slice(0, 30),
      errors,
      messages: (await live(agent.id)).messages.map((message) => ({ author: message.author, text: message.text.slice(0, 60) })),
    };
    report.passed = idleAt !== null;
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, "diag-report.json"), `${JSON.stringify(report, null, 2)}\n`);
  }

  if (SCENARIO === "empty") {
    await send(agent.id, "please EMPTY answer");
    await waitFor("the empty turn to finish", idle(agent.id), 240_000);
    const messages = (await live(agent.id)).messages;
    const outcome = answerFor(messages, "please EMPTY answer");
    await send(agent.id, "turn after empty");
    await waitFor("the turn after the empty one", idle(agent.id), 240_000);
    const later = (await live(agent.id)).messages;
    report.empty = {
      delivered: Boolean(outcome.mine),
      replyText: outcome.reply?.text ?? null,
      answered: outcome.answered,
      turnStatuses,
      errors,
      nextTurnAnswered: answerFor(later, "turn after empty").answered,
    };
    report.passed = outcome.answered && report.empty.nextTurnAnswered === true;
  }

  if (SCENARIO === "crash") {
    await send(agent.id, "turn SLOW6 before the crash");
    await waitFor("the slow turn to start", async () => (await live(agent.id)).activeTurnId !== null, 60_000);
    await new Promise((done) => setTimeout(done, 2_000));
    const killed = killHermes();
    const startedAt = Date.now();
    const SAMPLE = argValue("--sample", 45);
    const timeline: { seconds: number; activeTurnId: string | null; open: string[] }[] = [];
    let settled = false;
    for (let seconds = 0; seconds <= SAMPLE; seconds += 3) {
      const conversation = await live(agent.id);
      timeline.push({
        seconds,
        activeTurnId: conversation.activeTurnId,
        open: openDeliveries(agent.id).map((delivery) => delivery.status),
      });
      if (!conversation.activeTurnId && timeline.at(-1)?.open.length === 0) {
        settled = true;
        break;
      }
      await new Promise((done) => setTimeout(done, 3_000));
    }
    const afterCrash = (await live(agent.id)).messages;
    const crashedTurn = answerFor(afterCrash, "turn SLOW6 before the crash");
    let recovered = false;
    let afterRecovery: Shown[] = [];
    if (settled) {
      await send(agent.id, "turn after the crash");
      try {
        await waitFor("the turn after the crash", idle(agent.id), 60_000);
        recovered = true;
      } catch {
        recovered = false;
      }
      afterRecovery = (await live(agent.id)).messages;
    }
    report.crash = {
      killed: killed.length > 0,
      killPatterns: killed,
      timeline,
      crashedTurnSettledMs: Date.now() - startedAt,
      settled,
      crashedTurnStatuses: turnStatuses,
      crashedTurnAnswered: crashedTurn.answered,
      nextTurnAnswered: answerFor(afterRecovery, "turn after the crash").answered,
      recovered,
      errors,
    };
    report.passed = settled && recovered && report.crash.nextTurnAnswered === true;
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, "crash-report.json"), `${JSON.stringify(report, null, 2)}\n`);
  }

  if (SCENARIO === "hang") {
    await send(agent.id, "turn HANG now");
    await waitFor("the hung turn to start", async () => (await live(agent.id)).activeTurnId !== null, 60_000);
    await send(agent.id, "follow-up during the hang");
    let settled = true;
    try {
      await waitFor("the hung turn to settle", idle(agent.id), WAIT * 1_000);
    } catch {
      settled = false;
    }
    const messages = (await live(agent.id)).messages;
    report.hang = {
      settled,
      waitedMs: WAIT * 1_000,
      hungAnswered: answerFor(messages, "turn HANG now").answered,
      followUpDelivered: messages.some((message) => message.author === "user" && message.text === "follow-up during the hang"),
      followUpAnswered: answerFor(messages, "follow-up during the hang").answered,
      turnStatuses,
      errors,
      openDeliveries: openDeliveries(agent.id).map((delivery) => delivery.status),
    };
    report.passed = settled && report.hang.followUpAnswered === true;
  }

  if (SCENARIO === "followup-hang") {
    await send(agent.id, "turn HANG now");
    await waitFor("the hung turn to start", async () => (await live(agent.id)).activeTurnId !== null, 60_000);
    await send(agent.id, "follow-up 1");
    await new Promise((done) => setTimeout(done, 800));
    await send(agent.id, "follow-up 2");
    await new Promise((done) => setTimeout(done, 800));
    await send(agent.id, "follow-up 3");
    let settled = true;
    try {
      await waitFor("everything to settle", idle(agent.id), WAIT * 1_000);
    } catch {
      settled = false;
    }
    const messages = (await live(agent.id)).messages;
    const userTexts = messages.filter((message) => message.author === "user").map((message) => message.text);
    report.followupHang = {
      settled,
      delivered: ["follow-up 1", "follow-up 2", "follow-up 3"].filter((text) => userTexts.includes(text)),
      lost: ["follow-up 1", "follow-up 2", "follow-up 3"].filter((text) => !userTexts.includes(text)),
      answered: ["follow-up 1", "follow-up 2", "follow-up 3"].filter((text) => answerFor(messages, text).answered),
      openDeliveries: openDeliveries(agent.id).map((delivery) => delivery.status),
      turnStatuses,
      errors,
    };
    report.passed = report.followupHang.lost.length === 0 && (report.followupHang.answered as string[]).length === 3;
  }
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${SCENARIO}-report.json`), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, `${SCENARIO}-report.json`)}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
