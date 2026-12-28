import { setSystemTime } from "bun:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, type AgentEvent, type HiddenAgentsSnapshot } from "@dani-dex/contracts/ipc";
import { TEAM_API_ROUTES } from "@dani-dex/contracts/team-api-routes";
import {
  TEAM_APP_VERSION_HEADER,
  TEAM_CAPABILITIES_HEADER,
  TEAM_PROTOCOL_V1_WEBSOCKET,
  TEAM_PROTOCOL_VERSION_HEADER,
} from "@dani-dex/contracts/team-protocol";
import {
  AGENT_HIDDEN_CAPABILITY,
  AGENT_HIDDEN_CODECS,
  AGENT_HIDDEN_ROUTES,
  agentHiddenEvent,
} from "@dani-dex/contracts/team-protocol/agent-hidden-v1";
import { TEAM_PROTOCOL_V10 } from "@dani-dex/contracts/team-protocol/v10";
import { sourceText } from "@dani-dex/i18n/source";
import { plugin } from "bun";
import { Effect } from "effect";
import type { AgentService as AgentServiceType } from "../../../src/backend/agent/agent-service";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import type { DaniDexDatabase as DaniDexDatabaseType } from "../../../src/backend/dani-dex-database";
import { getString } from "../../../src/backend/protocol";
import type { MailboxStore as MailboxStoreType } from "../../../src/backend/stores/mailbox-store";
import type { TeamApiBrowser } from "../../../src/main/team-api/dependencies";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/agent-hide-restore-e2e");
const HOST_VERSION = "0.0.0-e2e";
const OWNER = { username: "owner-user", password: "owner-password-123" };
const MEMBER = { username: "member-user", password: "member-password-123" };
const STEP_DEADLINE_MS = 30_000;
const DAY = "2031-05-05";
const at = (time: string) => new Date(`${DAY}T${time}:00.000Z`);

const root = await mkdtemp(join(tmpdir(), "dani-dex-agent-hide-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const fakeHermes = join(root, "hermes");
const fakeLog = join(root, "hermes.jsonl");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { installFakeAgent } = await import("../../provider-fakes/host");
await installFakeAgent(fakeHermes, "hermes", { FAKE_LOG: fakeLog });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");
const { SidebarLayoutStore } = await import("../../../src/backend/stores/sidebar-layout-store");

plugin({
  name: "agent-hide-electron-boundary",
  setup(build) {
    class Inert {}
    build.module("electron", () => ({
      loader: "object",
      exports: {
        app: { getPath: () => tmpdir(), getVersion: () => HOST_VERSION, isPackaged: false, on: () => undefined },
        BrowserWindow: Object.assign(class extends Inert {}, { getAllWindows: () => [] }),
        MessageChannelMain: class extends Inert {},
        Notification: Object.assign(class extends Inert {}, { isSupported: () => false }),
        clipboard: {},
        dialog: {},
        ipcMain: { handle: () => undefined, removeHandler: () => undefined, on: () => undefined },
        nativeImage: {},
        net: {},
        powerMonitor: { on: () => undefined },
        safeStorage: { isEncryptionAvailable: () => false },
        screen: {},
        session: {},
        shell: { openExternal: async () => undefined },
        systemPreferences: {},
        webContents: { getAllWebContents: () => [] },
      },
    }));
  },
});

const { TeamApiServer } = await import("../../../src/main/team-api-server");
const { TeamStore } = await import("../../../src/main/team-store");

interface Step {
  name: string;
  passed: boolean;
  detail?: unknown;
  error?: string;
}

const report: { passed: boolean; findings: string[]; unverified: string[]; steps: Step[] } = {
  passed: false,
  findings: [],
  unverified: [
    "A real provider. A fake Hermes ACP agent answers each turn. The real Hermes is never started.",
    "A profile that a released version wrote. The first host of this check makes the hidden agent and writes no receipt of the one-time routine step.",
  ],
  steps: [],
};

async function step<T>(
  name: string,
  run: () => Promise<T>,
  summarize: (value: T) => unknown = (value) => value,
): Promise<T> {
  process.stdout.write(`- ${name}\n`);
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error(`No result within ${STEP_DEADLINE_MS} ms.`)), STEP_DEADLINE_MS);
      }),
    ]);
    report.steps.push({ name, passed: true, detail: summarize(value) });
    return value;
  } catch (error) {
    report.steps.push({ name, passed: false, error: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    clearTimeout(deadline);
  }
}

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(value: unknown, label: string): JsonObject {
  assert.ok(isRecord(value), `${label} is not an object.`);
  return value;
}

function text(value: unknown, label: string): string {
  assert.equal(typeof value, "string", `${label} is not text.`);
  return String(value);
}

const unused = () => Effect.die(new Error("Not used by this check."));
const agentBrowser: AgentBrowserHost = {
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
const teamBrowser: TeamApiBrowser = {
  listTabs: () => [],
  getControlState: () => ({ sessions: [] }),
  open: unused,
  activate: unused,
  navigate: unused,
  reload: unused,
  stop: unused,
  answerPermission: unused,
  takeUserControl: unused,
  startTeach: unused,
  stopTeach: () => [],
  releaseUserControl: () => {},
  releaseUserControlHeldBy: () => {},
  releaseUserControlRefused: () => {},
  close: unused,
  capturePreview: unused,
  setVisible: unused,
  getDisplayState: () => ({ tabs: [], activeTabId: null }),
  loadUrl: unused,
  isPrivate: () => false,
  startView: unused,
  dispatchViewInput: unused,
  copyViewSelection: unused,
  answerViewDialog: unused,
  importSignIn: unused,
  answerHttpSignIn: unused,
};

interface Host {
  database: DaniDexDatabaseType;
  agents: AgentServiceType;
  mailbox: MailboxStoreType;
  server: InstanceType<typeof TeamApiServer>;
  team: InstanceType<typeof TeamStore>;
  port: number;
  events: AgentEvent[];
}

let host: Host | null = null;
const sockets: WebSocket[] = [];

async function startHost(mode: "app" | "stores-only" = "app"): Promise<Host> {
  const database = new DaniDexDatabase(userData);
  const agentStore = new AgentStore(userData, home, database);
  const mailbox = new MailboxStore(userData, agentStore.sharedRoot, agentStore.database);
  const sidebar = new SidebarLayoutStore(join(userData, "sidebar-layout.json"));
  const team = new TeamStore(join(userData, "dani-dex-team-server-v2.json"));
  await runCauseEffect(sidebar.initialize());
  await runCauseEffect(team.initialize());
  if (!team.getIdentity()) await runCauseEffect(team.configure("E2E Host", OWNER.username, OWNER.password));
  const agents = new AgentService({
    store: agentStore,
    mailbox,
    browser: agentBrowser,
    sidebarLayout: sidebar,
    preferredProvider: "dani",
    offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
    timezone: () => "UTC",
  });
  const events: AgentEvent[] = [];
  agents.on("event", (event) => events.push(event));
  if (mode === "app") await runCauseEffect(agents.initialize());
  else {
    await runCauseEffect(agentStore.initialize());
    await runCauseEffect(mailbox.initialize());
  }
  const server = new TeamApiServer({
    store: team,
    agents,
    mailbox,
    browser: teamBrowser,
    sidebarLayout: sidebar,
    appVersion: HOST_VERSION,
    hiddenAgents: agents,
  });
  const port = await Effect.runPromise(server.start());
  return { database, agents, mailbox, server, team, port, events };
}

async function stopHost(): Promise<void> {
  if (!host) return;
  const stopping = host;
  host = null;
  await Effect.runPromise(stopping.server.stop()).catch(() => undefined);
  await runCauseEffect(stopping.agents.stop()).catch(() => undefined);
  stopping.database.close();
}

function current(): Host {
  assert.ok(host, "The host is not running.");
  return host;
}

async function call(
  method: string,
  path: string,
  input: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    [TEAM_PROTOCOL_VERSION_HEADER]: String(TEAM_PROTOCOL_V10),
    [TEAM_APP_VERSION_HEADER]: HOST_VERSION,
    [TEAM_CAPABILITIES_HEADER]: [AGENT_HIDDEN_CAPABILITY, "agent-runtime-snapshots"].join(","),
  };
  if (input.body !== undefined) headers["Content-Type"] = "application/json";
  if (input.token) headers.Authorization = `Bearer ${input.token}`;
  const response = await fetch(`http://127.0.0.1:${current().port}${path}`, {
    method,
    headers,
    body: input.body === undefined ? null : JSON.stringify(input.body),
  });
  const body = await response.text();
  return { status: response.status, body: body ? JSON.parse(body) : null };
}

async function hidden(path: string, token: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const codec = AGENT_HIDDEN_CODECS.get(path);
  assert.ok(codec, `No agent-hidden-v1 codec for ${path}.`);
  codec.request(body);
  const response = await call("POST", path, { token, body });
  return { status: response.status, body: codec.response(response.status, response.body) };
}

function hiddenIds(body: unknown): string[] {
  const agents = record(body, "hidden agents").agents;
  assert.ok(Array.isArray(agents));
  return agents.map((agent) => text(record(agent, "hidden agent").agentId, "agent id"));
}

async function login(credentials: { username: string; password: string }): Promise<string> {
  const response = await call("POST", TEAM_API_ROUTES.auth.login, { body: credentials });
  assert.equal(response.status, 200, `Sign-in returned ${response.status}.`);
  return text(record(response.body, "login").sessionToken, "session token");
}

async function openEvents(token: string): Promise<WebSocket> {
  const socket = new WebSocket(`ws://127.0.0.1:${current().port}${TEAM_API_ROUTES.events}`, [
    TEAM_PROTOCOL_V1_WEBSOCKET,
    `openbot-token.${token}`,
  ]);
  sockets.push(socket);
  await new Promise<void>((resolveOpen, reject) => {
    socket.addEventListener("open", () => resolveOpen(), { once: true });
    socket.addEventListener("error", () => reject(new Error("The event socket did not open.")), { once: true });
  });
  const snapshot = nextMessage(socket, (value) =>
    isRecord(value) && value.type === "runtime-snapshot" ? value : null,
  );
  socket.send(
    JSON.stringify({
      type: "agent-event-scope",
      includeConversations: false,
      capabilities: ["agent-runtime-snapshots", AGENT_HIDDEN_CAPABILITY],
    }),
  );
  await snapshot;
  return socket;
}

function nextMessage<T>(socket: WebSocket, pick: (value: unknown) => T | null): Promise<T> {
  return new Promise((resolveMessage, reject) => {
    const onMessage = (event: MessageEvent) => {
      const picked = pick(JSON.parse(String(event.data)));
      if (picked === null) return;
      socket.removeEventListener("message", onMessage);
      resolveMessage(picked);
    };
    socket.addEventListener("message", onMessage);
    socket.addEventListener("close", (event) => reject(new Error(`The event socket closed: ${event.code}.`)), {
      once: true,
    });
  });
}

function nextHiddenEvent(socket: WebSocket) {
  return nextMessage(socket, (value) => agentHiddenEvent(value));
}

function snapshotIds(snapshot: HiddenAgentsSnapshot): string[] {
  return snapshot.agents.map((agent) => agent.agentId);
}

function turns(): { turnId: string; text: string }[] {
  let log = "";
  try {
    log = readFileSync(fakeLog, "utf8");
  } catch {
    return [];
  }
  // A writer may be mid-line: the piece after the last newline is not whole yet.
  return log
    .split("\n")
    .slice(0, -1)
    .filter(Boolean)
    .map((line): unknown => JSON.parse(line))
    .filter((entry) => getString(entry, "event") === "prompt")
    .map((entry) => ({ turnId: getString(entry, "sessionId") ?? "", text: getString(entry, "text") ?? "" }));
}

async function waitFor<T>(read: () => T | null | undefined | false): Promise<T> {
  for (;;) {
    const value = read();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 25));
  }
}

try {
  setSystemTime(at("09:00"));
  host = await startHost("stores-only");
  const ownerToken = await login(OWNER);

  const setup = await step(
    "setup: an owner, a member with an event socket, and an agent with a routine",
    async () => {
      const { agents } = current();
      const agent = await runCauseEffect(
        agents.createAgentProfile({
          name: "Night watch",
          description: "Checks the logs.",
          avatarSeed: "hide",
          avatarHue: null,
        }),
      );
      const invite = await runCauseEffect(current().team.createInvite("member"));
      const joined = await call("POST", TEAM_API_ROUTES.join.server, {
        body: { inviteToken: invite.token, ...MEMBER },
      });
      assert.equal(joined.status, 201, `Join returned ${joined.status}.`);
      const routine = agents.createRoutine(
        {
          agentId: agent.id,
          name: "Hourly log check",
          instruction: "Check the logs.",
          active: true,
          timezone: "UTC",
          schedule: { kind: "custom", expression: "0 * * * *" },
          missedPolicy: "run-once",
        },
        { recordConversationEvent: false },
      );
      assert.equal(routine.trigger.nextRunAt, at("10:00").toISOString());
      const memberToken = await login(MEMBER);
      const read = await hidden(AGENT_HIDDEN_ROUTES.read, memberToken, {});
      assert.equal(read.status, 200);
      assert.deepEqual(hiddenIds(read.body), []);
      return { agentId: agent.id, routineId: routine.id, memberToken };
    },
    ({ agentId, routineId }) => ({ agentId, routineId }),
  );
  let socket = await openEvents(setup.memberToken);
  const routineOf = () => current().agents.listRoutines(setup.agentId)[0];
  const runsOf = () => current().agents.listRoutineRuns({ agentId: setup.agentId, routineId: setup.routineId }, true);

  await step("member: cannot hide an agent, and the request changes nothing", async () => {
    const refused = await hidden(AGENT_HIDDEN_ROUTES.set, setup.memberToken, { agentId: setup.agentId, hidden: true });
    assert.equal(refused.status, 403);
    assert.ok(
      JSON.stringify(refused.body).includes(sourceText("error.team.membersCannotHideAgents")),
      "The refusal does not name the reason.",
    );
    assert.deepEqual(snapshotIds(current().agents.listHiddenAgents()), []);
    return { status: refused.status };
  });

  await step("owner: hide reaches the member's socket and the host's events", async () => {
    const before = current().events.length;
    const event = nextHiddenEvent(socket);
    const response = await hidden(AGENT_HIDDEN_ROUTES.set, ownerToken, { agentId: setup.agentId, hidden: true });
    assert.equal(response.status, 200);
    assert.deepEqual(hiddenIds(response.body), [setup.agentId]);
    const received = await event;
    assert.deepEqual(
      received.agents.map((agent) => agent.agentId),
      [setup.agentId],
    );
    const types = current()
      .events.slice(before)
      .map((entry) => entry.type);
    assert.ok(types.includes("hidden-agents-changed") && types.includes("agents-changed"));
    const read = await hidden(AGENT_HIDDEN_ROUTES.read, setup.memberToken, {});
    assert.deepEqual(hiddenIds(read.body), [setup.agentId], "The member does not read the hidden agent.");
    const listed = await call("GET", TEAM_API_ROUTES.agents.all, { token: setup.memberToken });
    assert.equal(listed.status, 200);
    assert.ok(Array.isArray(listed.body));
    assert.ok(
      listed.body.some((agent) => record(agent, "agent").id === setup.agentId),
      "A hidden agent left /v1/agents.",
    );
    assert.equal(routineOf()?.active, true, "The hide turned the routine off.");
    return { hiddenAt: received.agents[0]?.hiddenAt, hostEvents: types };
  });

  await step("owner: hiding again answers the same list and sends no event", async () => {
    const before = current().events.length;
    const response = await hidden(AGENT_HIDDEN_ROUTES.set, ownerToken, { agentId: setup.agentId, hidden: true });
    assert.equal(response.status, 200);
    assert.deepEqual(hiddenIds(response.body), [setup.agentId]);
    assert.equal(current().events.length, before, "A request with no change sent an event.");
    return { unchanged: true };
  });

  await step("update: the routines of an agent hidden by an earlier version go off, and none runs", async () => {
    socket.close();
    await stopHost();
    setSystemTime(at("11:30"));
    host = await startHost();
    const { agents } = current();
    assert.deepEqual(snapshotIds(agents.listHiddenAgents()), [setup.agentId]);
    const read = await hidden(AGENT_HIDDEN_ROUTES.read, setup.memberToken, {});
    assert.equal(read.status, 200, "The member's session did not survive the restart.");
    assert.deepEqual(hiddenIds(read.body), [setup.agentId]);
    assert.equal(routineOf()?.active, false, "The update left the routine on.");
    assert.equal(agents.nextRoutineDueAt(), null, "The timer plans a routine that is off.");
    assert.equal(runsOf().length, 0, "The update made a routine run.");
    assert.equal(turns().length, 0, "The update started a turn.");
    socket = await openEvents(setup.memberToken);
    return { hidden: hiddenIds(read.body), routineActive: routineOf()?.active };
  });

  await step("hidden: the agent answers a message", async () => {
    const { agents, mailbox } = current();
    const sent = await call("POST", TEAM_API_ROUTES.agent.messages(setup.agentId), {
      token: setup.memberToken,
      body: { text: "Are you there?" },
    });
    assert.ok(sent.status < 300, `A hidden agent refused a message: ${sent.status} ${JSON.stringify(sent.body)}.`);
    const turn = await waitFor(() => turns().find((entry) => entry.text.includes("Are you there?")));
    const deliveryId = await waitFor(() => agents.listQueue(setup.agentId).deliveries[0]?.id);
    const status = await waitFor(() => {
      const delivery = mailbox.getDelivery(deliveryId)?.delivery;
      return delivery && !["queued", "starting", "running"].includes(delivery.status) ? delivery.status : null;
    });
    assert.equal(status, "completed", "The turn of the hidden agent did not complete.");
    assert.deepEqual(snapshotIds(agents.listHiddenAgents()), [setup.agentId], "The message put the agent back.");
    return { messageStatus: sent.status, turnId: turn.turnId, delivery: status };
  });

  await step("hidden: the routine that the user turns on again runs at its time", async () => {
    current().agents.updateRoutine(
      { agentId: setup.agentId, routineId: setup.routineId, active: true },
      { recordConversationEvent: false },
    );
    assert.equal(routineOf()?.trigger.nextRunAt, at("12:00").toISOString());
    assert.equal(current().agents.nextRoutineDueAt(), at("12:00").toISOString(), "The timer does not plan it.");
    socket.close();
    await stopHost();
    setSystemTime(at("12:30"));
    const before = turns().length;
    host = await startHost();
    assert.equal(routineOf()?.active, true, "The one-time step ran a second time.");
    const run = await waitFor(() => runsOf().find((entry) => entry.status === "succeeded"));
    assert.equal(run.scheduledFor, at("12:00").toISOString());
    const turn = turns().slice(before).at(-1);
    assert.ok(turn?.text.includes("Check the logs."), "The provider did not get the routine.");
    assert.deepEqual(snapshotIds(current().agents.listHiddenAgents()), [setup.agentId]);
    assert.equal(routineOf()?.trigger.nextRunAt, at("13:00").toISOString());
    socket = await openEvents(setup.memberToken);
    return { run: run.status, scheduledFor: run.scheduledFor, turnId: turn?.turnId };
  });

  await step("owner: restore puts the agent back in the list and changes no routine", async () => {
    const { agents } = current();
    const before = routineOf();
    const runs = runsOf().length;
    const started = turns().length;
    const event = nextHiddenEvent(socket);
    const response = await hidden(AGENT_HIDDEN_ROUTES.set, ownerToken, { agentId: setup.agentId, hidden: false });
    assert.equal(response.status, 200);
    assert.deepEqual(hiddenIds(response.body), []);
    assert.deepEqual((await event).agents, []);
    const routine = routineOf();
    assert.ok(routine && before);
    assert.equal(routine.active, true);
    assert.equal(routine.trigger.nextRunAt, before.trigger.nextRunAt, "Restore moved the routine.");
    assert.equal(runsOf().length, runs, "Restore made a routine run.");
    assert.equal(turns().length, started, "Restore started a turn.");
    assert.equal(agents.nextRoutineDueAt(), at("13:00").toISOString());
    return { nextRunAt: routine.trigger.nextRunAt, runs };
  });

  await step("restart: the restore persists", async () => {
    socket.close();
    await stopHost();
    host = await startHost();
    assert.deepEqual(snapshotIds(current().agents.listHiddenAgents()), []);
    const read = await hidden(AGENT_HIDDEN_ROUTES.read, setup.memberToken, {});
    assert.deepEqual(hiddenIds(read.body), []);
    return { hidden: [] };
  });

  report.passed = true;
} finally {
  setSystemTime();
  for (const socket of sockets) socket.close();
  await stopHost();
  await rm(root, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`Report: ${join(OUT, "report.json")}\n`);
}
