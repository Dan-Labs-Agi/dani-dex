import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, type AgentEvent, defaultProviderModel } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import { createSteerNoteWindow, type SteerNoteWindow } from "./steer-note-window";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/steer-note-place-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-steer-note-place-"));
const home = join(root, "home");
const userData = join(root, "user-data");
const executable = join(root, "bin", "codex");
const stepsFile = join(root, "steps.json");
const CLOCK_DIFFERENCE_MS = 3_600_000;

process.env.HOME = home;
process.env.CODEX_HOME = join(home, ".codex");
process.env.DANI_DEX_CODEX_PATH = executable;
mkdirSync(home, { recursive: true });

const { installFakeAgent } = await import("../../provider-fakes/host");
const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

const FIRST_UPDATE = "I read the notes first.";
const SECOND_UPDATE = "I keep the old names now.";
const ANSWER = "Here is the plan with the old names.";
const NOTE = "Also keep the old function names.";
const say = (text: string, phase: "commentary" | "final_answer") => ({ say: text, startPhase: phase, phase });
const REQUEST = "Make a plan.";
const LATER_ANSWER = "I read the note now.";
const LINE = "(line of the turn)";
const LATE_QUEUE = "queue of the note is late";
const STEPS_WITH_NOTE = [
  `thinking: ${FIRST_UPDATE}`,
  "progress: Reading the file notes.md…",
  `note: ${NOTE}`,
  "progress: Reading the file points.md…",
  `thinking: ${SECOND_UPDATE}`,
];
const LATER_LINE = "(line of the next turn)";
const GIVEN_CHAT = [REQUEST, LINE, FIRST_UPDATE, NOTE, SECOND_UPDATE, ANSWER];
const ONLY_NOTE = [{ steer: "read" }, say(ANSWER, "final_answer")];
const workWithNote = (steer: "read" | "unread") => [
  say(FIRST_UPDATE, "commentary"),
  { tool: "cat notes.md" },
  { steer },
  { tool: "cat points.md" },
  say(SECOND_UPDATE, "commentary"),
  say(ANSWER, "final_answer"),
];

type Place = "not shown" | "queue" | "chat, given" | "chat, own turn" | "chat and queue";
interface CaseReport {
  chat: string[];
  steps: string[];
  places: Place[];
  waitedOutsideQueue: Place[];
}
const report: { cases: Record<string, CaseReport>; passed: boolean; error?: string } = { cases: {}, passed: false };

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

await installFakeAgent(executable, "codex-stream", {
  FAKE_STEPS_FILE: stepsFile,
  FAKE_MODEL: defaultProviderModel("codex"),
});
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "codex",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "codex"),
  busyMessageMode: () => "steer",
});

function placeOf(window: SteerNoteWindow, noteId: string): Place {
  const row = window.rows().find((candidate) => candidate.id === noteId);
  const queued = window.queued().includes(noteId);
  if (row && queued) return "chat and queue";
  if (row) return row.steered ? "chat, given" : "chat, own turn";
  return queued ? "queue" : "not shown";
}

interface CaseOptions {
  clockDifferenceMs?: number;
  joinedServer?: boolean;
  lateQueue?: boolean;
  away?: "when the note comes" | "when the note comes, old chat first" | "when the note returns";
  deletesReturnedNote?: boolean;
}

async function runCase(
  name: string,
  work: readonly object[],
  {
    clockDifferenceMs = 0,
    joinedServer = clockDifferenceMs !== 0,
    lateQueue = false,
    away,
    deletesReturnedNote = false,
  }: CaseOptions = {},
): Promise<CaseReport> {
  const firstTool = work.some((step) => "tool" in step);
  writeFileSync(stepsFile, JSON.stringify([say("Ready.", "final_answer")]));
  const agent = await runCauseEffect(
    agents.createAgent({
      name,
      description: "Gets a note while it works.",
      avatarSeed: "steer-note",
      avatarHue: null,
      initialMessage: "Start.",
      provider: "codex",
    }),
  );
  const window = createSteerNoteWindow(
    { id: agent.id, provider: "codex" },
    {
      joinedServer,
      hostClockAheadMs: clockDifferenceMs,
      refreshesOnlyTheOpenChat: away === "when the note comes, old chat first",
    },
  );
  let deletion: Promise<void> | undefined;
  const places: Place[] = [];
  const waitedOutsideQueue: Place[] = [];
  let noteId: string | undefined;
  let turnId: string | undefined;
  const workStarted = Promise.withResolvers<void>();
  let queueHeld = false;
  const receive = (event: AgentEvent) => {
    if (event.type === "queue-changed" && queueHeld) return;
    window.receive(event);
    if (lateQueue && event.type === "queue-changed")
      queueHeld = event.snapshot.deliveries.some(({ text, status }) => text === NOTE && status === "queued");
    if (!turnId && (event.type === "turn-progress" || (event.type === "turn-started" && !firstTool))) {
      turnId = event.turnId;
      workStarted.resolve();
    }
    if (!noteId || !turnId) return;
    const back =
      away === "when the note returns"
        ? window.waits(noteId)
        : window.received(noteId) && window.liveSteps(turnId) === 2;
    if (!window.chatOpen() && back) window.openChat();
    if (!window.chatOpen()) return;
    const place = placeOf(window, noteId);
    const justGiven = place === "chat, given" && !places.includes(place);
    if (places.at(-1) !== place) places.push(place);
    if (place !== "queue" && window.waits(noteId)) waitedOutsideQueue.push(place);
    if (away === "when the note returns" && justGiven) window.closeChat();
    if (deletesReturnedNote && !deletion && places.length > 2 && window.waits(noteId))
      deletion = runCauseEffect(agents.cancelQueuedMessage(agent.id, noteId));
  };
  const idle = async () => {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const { activeTurnId } = await runCauseEffect(agents.readConversation(agent.id));
      const open = agents
        .listQueue(agent.id)
        .deliveries.some(({ status }) => ["queued", "starting", "running"].includes(status));
      if (!activeTurnId && !open) return;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for the end of the turns: ${name}.`);
      await new Promise((done) => setTimeout(done, 20));
    }
  };
  await idle();
  agents.on("event", receive);
  try {
    writeFileSync(stepsFile, JSON.stringify(work));
    await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: REQUEST }));
    await workStarted.promise;
    writeFileSync(stepsFile, JSON.stringify([say(LATER_ANSWER, "final_answer")]));
    if (away && away !== "when the note returns") window.closeChat();
    const receipt = await runCauseEffect(agents.sendMessage({ agentId: agent.id, text: NOTE }));
    noteId = receipt.deliveries[0]?.id;
    assert.ok(noteId && turnId, "The note has a delivery, and the turn has an id.");
    if (window.chatOpen()) places.push(placeOf(window, noteId));
    await idle();
    await deletion;
    const rows = window.rows();
    const from = rows.findIndex((row) => row.body === REQUEST);
    const result: CaseReport = {
      chat: rows
        .slice(from)
        .map((row) => (row.kind !== "thinking" ? row.body : row.turnId === turnId ? LINE : LATER_LINE)),
      steps: window.steps(turnId).map((step) => `${step.kind}: ${step.text}`),
      places,
      waitedOutsideQueue,
    };
    report.cases[name] = result;
    return result;
  } finally {
    agents.off("event", receive);
    window.dispose();
  }
}

try {
  await runCauseEffect(agents.initialize());
  const read = await runCase("read", workWithNote("read"));
  assert.deepEqual(read.chat, GIVEN_CHAT, "The note stands under the line, after the update that came before it.");
  assert.deepEqual(read.steps, STEPS_WITH_NOTE);
  assert.equal(read.places.at(-1), "chat, given");

  for (const [name, difference] of [
    ["joined server, clock ahead", CLOCK_DIFFERENCE_MS],
    ["joined server, clock behind", -CLOCK_DIFFERENCE_MS],
  ] as const) {
    const joined = await runCase(name, workWithNote("read"), { clockDifferenceMs: difference });
    assert.deepEqual(joined.chat, GIVEN_CHAT);
    assert.deepEqual(
      joined.steps.filter((step) => !step.startsWith("thinking")),
      ["progress: Reading the file notes.md…", `note: ${NOTE}`, "progress: Reading the file points.md…"],
      "The note stands between the steps in the order of arrival.",
    );
  }

  for (const away of ["when the note comes", "when the note comes, old chat first"] as const) {
    const opened = await runCase(`joined server, chat not open ${away}`, workWithNote("read"), {
      joinedServer: true,
      away,
    });
    assert.deepEqual(opened.chat, GIVEN_CHAT);
    assert.deepEqual(opened.steps, STEPS_WITH_NOTE, `A note that came earlier keeps its place: ${away}.`);
  }

  const late = await runCase(LATE_QUEUE, workWithNote("read"), { lateQueue: true });
  assert.deepEqual(late.chat, GIVEN_CHAT, "An old queue does not take a given note out of the chat.");
  assert.equal(late.places.at(-1), "chat, given");
  assert.ok(late.waitedOutsideQueue.length > 0, "The queue of this case still lists the note.");

  const onlyNote = await runCase("only a note", ONLY_NOTE);
  assert.deepEqual(onlyNote.steps, [], "A note alone does not make a list of steps.");
  assert.equal(onlyNote.places.at(-1), "chat, given");

  const unread = await runCase("unread", workWithNote("unread"));
  assert.deepEqual(
    unread.chat,
    [REQUEST, LINE, FIRST_UPDATE, SECOND_UPDATE, ANSWER, NOTE, LATER_LINE, LATER_ANSWER],
    "A note that the agent did not read starts the next turn.",
  );
  assert.ok(!unread.steps.some((step) => step.startsWith("note")), "The old turn does not keep the note.");
  const given = unread.places.indexOf("chat, given");
  assert.ok(given >= 0 && unread.places[given + 1] === "queue", "The note goes from the chat to the queue panel.");
  assert.equal(unread.places.at(-1), "chat, own turn");

  const away = "when the note returns";
  const reopened = await runCase(`chat not open ${away}`, workWithNote("unread"), { away });
  assert.deepEqual(reopened.places, unread.places);
  assert.deepEqual(
    reopened.waitedOutsideQueue,
    [],
    "A chat that opens again does not say that the agent has a returned note.",
  );

  const deleted = await runCase("unread, then deleted", workWithNote("unread"), { deletesReturnedNote: true });
  assert.deepEqual(deleted.chat, [REQUEST, LINE, FIRST_UPDATE, SECOND_UPDATE, ANSWER]);
  assert.deepEqual(
    deleted.places,
    ["queue", "chat, given", "queue", "not shown"],
    "A note that the person deletes does not come back in the chat.",
  );

  for (const [name, { waitedOutsideQueue }] of Object.entries(report.cases))
    if (name !== LATE_QUEUE)
      assert.deepEqual(waitedOutsideQueue, [], `A note that waits is in the queue panel only: ${name}.`);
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
