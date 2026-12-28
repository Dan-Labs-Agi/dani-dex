import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import type { AgentCliInfo } from "../../../src/backend/process/cli";
import {
  type AppServerNotification,
  type AppServerRequest,
  getString,
  isRecord,
  type RequestId,
  type ResponseDecoder,
} from "../../../src/backend/protocol";
import type { AgentClient, DiagnosticOrigin } from "../../../src/backend/providers/agent-client";
import { providerSync } from "../../../src/backend/providers/provider-client-effects";
import type { ReadProviderHistory } from "../../../src/backend/providers/provider-history";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/steer-before-turn-id-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-steer-before-turn-id-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const standInLog = join(root, "hermes.jsonl");
const fakeHermes = join(root, "hermes");
const WORK = "Please refactor the parser.";
const STEER = "Also keep the old function names.";
const STEERED_ANSWER = "Done, and the old names stay.";
const BUSY = "Keep this follow-up";
const AFTER_STOP = "Stop that and list the tests.";

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { AcpAgentClient } = await import("../../../src/backend/providers/acp/acp-client");
const { HERMES_ACP_FLAVOR } = await import("../../../src/backend/providers/acp/acp-flavor");
const { installFakeAgent } = await import("../../provider-fakes/host");
const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

interface ClientEvents {
  notification: [notification: AppServerNotification];
  request: [request: AppServerRequest];
  exit: [error: Error];
  diagnostic: [message: string, origin?: DiagnosticOrigin];
}

interface Signal {
  promise: Promise<void>;
  resolve: () => void;
}

interface HeldStart {
  entered: Signal;
  release: Signal;
}

function signal(): Signal {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let heldStart: HeldStart | null = null;
let releaseHeldStart = () => {};
let turnStarts = 0;
let failNextInterrupt = false;

class HermesStandIn extends EventEmitter<ClientEvents> implements AgentClient {
  readonly provider = "dani";
  readonly contextCompaction: NonNullable<AgentClient["contextCompaction"]>;
  readonly #real: InstanceType<typeof AcpAgentClient>;
  readonly readHistory?: ReadProviderHistory;

  constructor(cli: AgentCliInfo) {
    super();
    this.#real = new AcpAgentClient(cli, 30_000, {
      provider: "dani",
      flavor: HERMES_ACP_FLAVOR,
      argv: ["acp"],
      env: {},
      signInMessage: "",
    });
    this.contextCompaction = this.#real.contextCompaction ?? "unsupported";
    if (this.#real.readHistory) this.readHistory = this.#real.readHistory;
    this.#real.on("notification", (notification) => this.emit("notification", notification));
    this.#real.on("request", (request) => this.emit("request", request));
    this.#real.on("diagnostic", (message, origin) => this.emit("diagnostic", message, origin));
    this.#real.on("exit", (error) => this.emit("exit", error));
  }

  get running(): boolean {
    return this.#real.running;
  }

  start(): void {
    this.#real.start();
  }

  stop() {
    return this.#real.stop();
  }

  canReleaseProcess = () => this.#real.canReleaseProcess?.() ?? false;

  runsTurn(externalThreadId: string, turnId: string): boolean {
    return this.#real.runsTurn?.(externalThreadId, turnId) ?? false;
  }

  releaseThread(externalThreadId: string) {
    return this.#real.releaseThread(externalThreadId);
  }

  releaseIdleThreads() {
    return this.#real.releaseIdleThreads();
  }

  request<T>(method: string, params: unknown, decoder: ResponseDecoder<T>, timeoutMs?: number) {
    if (!this.#real.running) return this.#real.request(method, params, decoder, timeoutMs);
    switch (method) {
      case "turn/start": {
        turnStarts += 1;
        const held = heldStart;
        if (!held) return this.#real.request(method, params, decoder, timeoutMs);
        heldStart = null;
        return Effect.suspend(() => {
          held.entered.resolve();
          return Effect.promise(() => held.release.promise);
        }).pipe(Effect.andThen(this.#real.request(method, params, decoder, timeoutMs)));
      }
      case "turn/interrupt":
        if (!failNextInterrupt) return this.#real.request(method, params, decoder, timeoutMs);
        failNextInterrupt = false;
        return providerSync(() => {
          throw new Error("The stand-in refuses this stop.");
        });
      default:
        return this.#real.request(method, params, decoder, timeoutMs);
    }
  }

  notify(): void {
    this.#real.notify();
  }

  respond(id: RequestId, result: unknown): void {
    this.#real.respond(id, result);
  }

  respondError(id: RequestId, error: Parameters<AgentClient["respondError"]>[1]): void {
    this.#real.respondError(id, error);
  }
}

const report: {
  standInEvents?: string[];
  steerStatusWhileStarting?: string | null;
  activeTurnWhileStarting?: string | null;
  turnStarts?: number;
  steerStatus?: string | null;
  steerFallback?: string | null;
  failedStop?: { refused: string; standInEvents: string[]; turnStarts: number; steerFallback: string | null };
  busyStop?: { standInEvents: string[]; statuses: string[] };
  sustained?: { turns: number; messages: number; steers: number };
  stopThenSend?: { prompts: string[]; status: string | null; turnStarts: number };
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

const standInEvents = (): string[] =>
  existsSync(standInLog)
    ? readFileSync(standInLog, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .flatMap((line) => {
          const entry = JSON.parse(line);
          if (!isRecord(entry) || getString(entry, "event") !== "prompt") return [];
          const text = getString(entry, "text") ?? "";
          if (text.includes(WORK)) return ["work"];
          if (entry.duringTurn === true) return [text.includes(STEER) ? "steer-during-turn" : "other-during-turn"];
          return ["other"];
        })
    : [];

const promptsWith = (mark: string): string[] =>
  readFileSync(standInLog, "utf8")
    .trim()
    .split("\n")
    .flatMap((line) => {
      const entry = JSON.parse(line);
      if (!isRecord(entry) || getString(entry, "event") !== "prompt") return [];
      if (!getString(entry, "text")?.includes(mark)) return [];
      return [entry.duringTurn === true ? "during-turn" : "own-turn"];
    });

await installFakeAgent(fakeHermes, "hermes", {
  FAKE_LOG: standInLog,
  FAKE_HOLD_MARK: WORK,
  FAKE_STEER_REPLY: STEERED_ANSWER,
  FAKE_BUSY_MARK: BUSY,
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
  clientFactory: (_provider, cli) => new HermesStandIn(cli),
});
try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Early steer",
      description: "Checks a message sent before the running turn has an id.",
      avatarSeed: "early-steer",
      avatarHue: null,
      initialMessage: "Start.",
    }),
  );
  const live = () => runCauseEffect(agents.readConversation(agent.id));
  const delivery = (id: string) => agents.listQueue(agent.id).deliveries.find((item) => item.id === id);
  const idle = async () =>
    !(await live()).activeTurnId &&
    !agents
      .listQueue(agent.id)
      .deliveries.some((item) => ["queued", "starting", "running", "steering"].includes(item.status));
  await waitFor("the first turn to end", idle);

  const held: HeldStart = { entered: signal(), release: signal() };
  heldStart = held;
  releaseHeldStart = () => held.release.resolve();
  await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: WORK }));
  await held.entered.promise;

  const steer = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: STEER }));
  const steerId = steer.deliveries[0]?.id;
  assert.ok(steerId, "The second message has a delivery.");
  report.steerStatusWhileStarting = delivery(steerId)?.status ?? null;
  report.activeTurnWhileStarting = (await live()).activeTurnId;
  assert.equal(report.steerStatusWhileStarting, "queued", "The second message waits while the turn starts.");
  assert.equal(report.activeTurnWhileStarting, null, "The turn has no id while it starts.");
  held.release.resolve();

  await waitFor("the steered answer and the end of all turns", async () => {
    const conversation = await live();
    return conversation.messages.some((message) => message.text === STEERED_ANSWER) && (await idle());
  });
  report.standInEvents = standInEvents();
  assert.deepEqual(
    report.standInEvents,
    ["other", "work", "steer-during-turn"],
    "The second message joins the running turn.",
  );
  report.turnStarts = turnStarts;
  report.steerStatus = delivery(steerId)?.status ?? null;
  report.steerFallback = delivery(steerId)?.steerFallback ?? null;
  assert.equal(report.turnStarts, 2, "The second message starts no turn of its own.");
  assert.equal(report.steerFallback, null, "The second message does not fall back to the queue.");

  await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: WORK }));
  await waitFor("the second work turn", () => standInEvents().length === 4);
  const runningTurnId = await waitFor("the running turn id", async () => (await live()).activeTurnId);
  failNextInterrupt = true;
  const refused = await runCauseEffect(agents.interrupt(agent.id, runningTurnId)).then(
    () => null,
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
  assert.ok(refused, "The stand-in refuses the stop.");
  const afterStop = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: STEER }));
  const afterStopId = afterStop.deliveries[0]?.id;
  assert.ok(afterStopId, "The message after the failed stop has a delivery.");
  await waitFor("the steer after the failed stop and the end of all turns", async () => {
    return standInEvents().length === 5 && (await idle());
  });
  report.failedStop = {
    refused,
    standInEvents: standInEvents().slice(3),
    turnStarts,
    steerFallback: delivery(afterStopId)?.steerFallback ?? null,
  };
  assert.deepEqual(report.failedStop.standInEvents, ["work", "steer-during-turn"], "A failed stop keeps steering.");
  assert.equal(report.failedStop.turnStarts, 3, "The message after the failed stop starts no turn of its own.");

  // A busy rejection means Hermes never admitted the steer. Stop only cancels the original turn.
  await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: WORK }));
  await waitFor("the held prompt", () => standInEvents().length === 6);
  const heldTurn = await waitFor("the held turn id", async () => (await live()).activeTurnId);
  const followUps = [`${BUSY} one.`, `${BUSY} two.`, `${BUSY} three.`];
  const ids: string[] = [];
  for (const text of followUps) {
    const receipt = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text }));
    const id = receipt.deliveries[0]?.id;
    assert.ok(id);
    ids.push(id);
  }
  await waitFor(
    "all three refused steers in the queue",
    () => standInEvents().length === 9 && ids.every((id) => delivery(id)?.status === "queued"),
  );
  await runCauseEffect(agents.interrupt(agent.id, heldTurn));
  await waitFor("the queue to drain after stopping", idle);
  const items = ids.map((id) => mailbox.getDelivery(id)?.delivery);
  const statuses = items.map((item) => item?.status ?? "missing");
  report.busyStop = { standInEvents: standInEvents().slice(5), statuses };
  assert.deepEqual(statuses, ["completed", "completed", "completed"]);
  const batch = items[0]?.turnId;
  assert.ok(batch && batch !== heldTurn && items.every((item) => item?.turnId === batch));
  const messages = (await live()).messages.filter((message) => message.turnId === batch);
  assert.deepEqual(
    messages.filter((message) => message.author === "user").map((message) => message.text),
    followUps,
  );
  assert.ok(messages.some((message) => message.author === "assistant" && message.text.trim()));
  assert.equal(turnStarts, 5, "The refused steers start one batch after the stop.");

  // Keep using this same session after the interrupt. A stuck or duplicated steer can surface on a later turn.
  const previousMessages = new Set((await live()).messages.map((message) => message.id));
  const sent: string[] = [];
  const completedTurns = new Set<string>();
  for (let round = 1; round <= 20; round++) {
    const steer = round % 5 === 0;
    const text = `Reliability ${round}: ${steer ? WORK : "Check the parser."}`;
    const receipt = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text }));
    const id = receipt.deliveries[0]?.id;
    assert.ok(id);
    sent.push(text);
    if (steer) {
      await waitFor(`active turn ${round}`, async () => (await live()).activeTurnId);
      const followUp = `Reliability ${round}: ${STEER}`;
      await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: followUp }));
      sent.push(followUp);
    }
    await waitFor(`completion of turn ${round}`, idle);
    const item = mailbox.getDelivery(id)?.delivery;
    assert.equal(item?.status, "completed");
    assert.ok(item.turnId);
    completedTurns.add(item.turnId);
  }
  // Memory review can start a separate background session. Count only turns in the conversation under test.
  const sustained = (await live()).messages.filter((message) => !previousMessages.has(message.id));
  assert.deepEqual(
    sustained.filter((message) => message.author === "user").map((message) => message.text),
    sent,
    "Every request and mid-reply follow-up appears exactly once, in order.",
  );
  for (const id of completedTurns)
    assert.ok(
      sustained.some((message) => message.turnId === id && message.author === "assistant" && message.text.trim()),
    );
  assert.equal(completedTurns.size, 20);
  assert.deepEqual(
    new Set(sustained.filter((message) => message.author === "user").map((message) => message.turnId)),
    completedTurns,
    "A mid-reply steer must not start an extra turn.",
  );
  report.sustained = { turns: completedTurns.size, messages: sent.length, steers: sent.length - completedTurns.size };

  await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: WORK }));
  const turnToStop = await waitFor("the turn to stop", async () => (await live()).activeTurnId);
  await runCauseEffect(agents.interrupt(agent.id, turnToStop));
  const note = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: AFTER_STOP }));
  const noteId = note.deliveries[0]?.id;
  assert.ok(noteId, "The message after the stop has a delivery.");
  await waitFor("the end of the turn after the stop", idle);
  const noteDelivery = mailbox.getDelivery(noteId)?.delivery;
  report.stopThenSend = { prompts: promptsWith(AFTER_STOP), status: noteDelivery?.status ?? null, turnStarts };
  assert.ok(report.stopThenSend.prompts.includes("own-turn"), "The agent gets the message in a turn of its own.");
  assert.ok(!report.stopThenSend.prompts.includes("during-turn"), "The stopped turn does not get the message.");
  assert.equal(noteDelivery?.status, "completed");
  assert.ok(noteDelivery?.turnId && noteDelivery.turnId !== turnToStop, "The stopped turn does not hold the message.");
  assert.deepEqual(
    (await live()).messages.filter((message) => message.text === AFTER_STOP).map((message) => message.turnId),
    [noteDelivery.turnId],
    "The chat shows the message once.",
  );
  report.passed = true;
} catch (error) {
  report.standInEvents ??= standInEvents();
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  releaseHeldStart();
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
