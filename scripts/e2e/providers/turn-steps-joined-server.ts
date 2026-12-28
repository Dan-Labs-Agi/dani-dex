import "../hosting/team-api-routes-e2e-electron.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { type AgentTask, isAgentTasksSnapshot } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { TEAM_API_ROUTES } from "@dani-dex/contracts/team-api-routes";
import { TEAM_PROTOCOL_V1_WEBSOCKET } from "@dani-dex/contracts/team-protocol";
import { AGENT_TASK_WORK_CAPABILITY, AGENT_TASKS_ROUTES } from "@dani-dex/contracts/team-protocol/agent-tasks-v1";
import { teamCapabilitiesForProtocol } from "@dani-dex/contracts/team-protocol/current";
import { optionalTeamEvent } from "@dani-dex/contracts/team-protocol/optional-events";
import { TEAM_PROTOCOL_V10 } from "@dani-dex/contracts/team-protocol/v10";
import { Effect } from "effect";
import type { AgentService } from "../../../src/backend/agent/agent-service";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import type { MailboxStore } from "../../../src/backend/stores/mailbox-store";
import type { TeamApiBrowser } from "../../../src/main/team-api/dependencies";

const HOST_VERSION = "0.0.0-e2e";
const OWNER = { username: "owner-user", password: "owner-password-123" };
const CURRENT = teamCapabilitiesForProtocol(TEAM_PROTOCOL_V10);
const RELEASED = CURRENT.filter((capability) => capability !== AGENT_TASK_WORK_CAPABILITY);

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: TeamApiBrowser = {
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

export interface JoinedClient {
  events: AgentTask[];
  list(agentId: string): Promise<AgentTask[]>;
}

export async function startJoinedServer(userData: string, agents: AgentService, mailbox: MailboxStore) {
  const { TeamApiServer } = await import("../../../src/main/team-api-server");
  const { TeamStore } = await import("../../../src/main/team-store");
  const { SidebarLayoutStore } = await import("../../../src/backend/stores/sidebar-layout-store");
  const { requestJson } = await import("../../../src/main/remote-servers/remote-server-http");
  const sidebarLayout = new SidebarLayoutStore(join(userData, "sidebar-layout.json"));
  const store = new TeamStore(join(userData, "dani-dex-team-server-v2.json"));
  await runCauseEffect(sidebarLayout.initialize());
  await runCauseEffect(store.initialize());
  await runCauseEffect(store.configure("E2E Host", OWNER.username, OWNER.password));
  const server = new TeamApiServer({
    store,
    agents,
    mailbox,
    browser,
    sidebarLayout,
    agentTasks: agents,
    appVersion: HOST_VERSION,
  });
  const port = await Effect.runPromise(server.start());
  const request = (path: string, body: unknown, capabilities: typeof CURRENT, token?: string) =>
    Effect.runPromise(
      requestJson(`http://127.0.0.1:${port}`, path, (value) => value, {
        body,
        protocol: TEAM_PROTOCOL_V10,
        appVersion: HOST_VERSION,
        capabilities,
        ...(token ? { token } : {}),
      }),
    );
  const session = await request(TEAM_API_ROUTES.auth.login, OWNER, CURRENT);
  assert.ok(isDynamicRecord(session) && typeof session.sessionToken === "string");
  const token = session.sessionToken;
  const sockets: WebSocket[] = [];

  async function connect(capabilities: typeof CURRENT): Promise<JoinedClient> {
    const events: AgentTask[] = [];
    const socket = new WebSocket(`ws://127.0.0.1:${port}${TEAM_API_ROUTES.events}`, [
      TEAM_PROTOCOL_V1_WEBSOCKET,
      `openbot-token.${token}`,
    ]);
    sockets.push(socket);
    await new Promise<void>((opened, reject) => {
      socket.addEventListener("open", () => opened(), { once: true });
      socket.addEventListener("error", () => reject(new Error("The event socket did not open.")), { once: true });
    });
    const ready = new Promise<void>((done) => {
      socket.addEventListener("message", (message) => {
        const value = JSON.parse(String(message.data));
        if (isDynamicRecord(value) && value.type === "runtime-snapshot") done();
        const event = optionalTeamEvent(value);
        if (event?.type === "agent-tasks-changed") events.push(...event.snapshot.tasks);
      });
    });
    socket.send(JSON.stringify({ type: "agent-event-scope", includeConversations: false, capabilities }));
    await ready;
    return {
      events,
      async list(agentId) {
        const snapshot = await request(AGENT_TASKS_ROUTES.list, { agentId }, capabilities, token);
        assert.ok(isAgentTasksSnapshot(snapshot), "The joined client reads the threads.");
        return snapshot.tasks;
      },
    };
  }

  return {
    current: await connect(CURRENT),
    released: await connect(RELEASED),
    async stop() {
      for (const socket of sockets) socket.close();
      await Effect.runPromise(server.stop()).catch(() => undefined);
    },
  };
}
