import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  AGENT_PROVIDERS,
  type AgentApproval,
  type AgentMode,
  agentModes,
  agentModeUpdate,
  DEFAULT_APPROVAL_AUTOMATION_PREFERENCE,
  decodeAgentAdminSettings,
} from "@dani-dex/contracts/ipc";
import {
  AGENT_ADMIN_CAPABILITY,
  AGENT_ADMIN_CODECS,
  AGENT_ADMIN_MODE_CAPABILITY,
  AGENT_ADMIN_ROUTES,
} from "@dani-dex/contracts/team-protocol/agent-admin-v1";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import type { HermesStep } from "../../provider-fakes/agents/hermes-script";
import { installFakeAgent, readJsonl } from "../../provider-fakes/host";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/yolo-mode-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-yolo-mode-"));
const home = join(root, "home");
const userData = join(root, "user-data");
const fakeHermes = join(root, "bin", "hermes");
const scriptsFile = join(root, "scripts.json");
const callLog = join(root, "calls.jsonl");

delete process.env.HERMES_HOME;
process.env.HOME = home;
process.env.DANI_HERMES_ROOT = join(home, "hermes-root");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");
const { ApprovalAutomation } = await import("../../../src/main/approval-automation-store");
const { createAgentAdminSettings } = await import("../../../src/main/agent-admin-settings");
const { routeAgentAdmin } = await import("../../../src/main/team-api/agents/route-agent-admin");

const APP_TOOL = "mcp__editor_linear_1a2b3c4d__create_issue";
const PAYMENT = "Fill payment card 'Visa' on https://shop.example";
const outside = join(root, "outside", "notes.txt");
const instructions = join(root, "outside", "AGENTS.md");
const SCRIPTS: Record<string, HermesStep[]> = {
  risky: [{ gated: "terminal", input: { command: "rm -rf build" }, engineAsks: "command" }],
  background: [{ gated: "terminal", input: { command: "rm -rf build &" }, engineAsks: "command" }],
  script: [{ gated: "terminal", input: { command: "git push" }, engineAsks: "command", fromScript: true }],
  code: [{ gated: "execute_code", input: { code: "import os; os.remove('a')" } }],
  file: [{ gated: "write_file", input: { path: outside }, engineAsks: "edit" }],
  instructions: [{ gated: "write_file", input: { path: instructions }, engineAsks: "write" }],
  app: [{ gated: APP_TOOL, input: { title: "Tea" } }],
  read: [{ gated: "mcp__editor_linear_1a2b3c4d__list_issues", input: {} }],
  own: [{ gated: "mcp__editor_dani_1a2b3c4d__create_agent", input: {} }],
  payment: [
    { gated: "terminal", input: { command: PAYMENT } },
    { gated: "browser_vault", input: { message: PAYMENT }, engineAsks: "payment" },
  ],
};
for (const steps of Object.values(SCRIPTS)) steps.push({ say: "The work is done." });

type Asked = Pick<AgentApproval, "kind" | "command">;
const EXPECTED: Record<string, Partial<Record<AgentMode, number>>> = {
  risky: { ask: 1, auto: 1, yolo: 0, bypass: 0 },
  background: { yolo: 0 },
  script: { ask: 1, auto: 1, yolo: 0, bypass: 0 },
  code: { auto: 1, yolo: 0, bypass: 0 },
  file: { ask: 1, auto: 1, yolo: 0, bypass: 0 },
  instructions: { yolo: 0, bypass: 0 },
  app: { ask: 1, auto: 1, yolo: 1, bypass: 0 },
  read: { ask: 0, auto: 0, yolo: 0, bypass: 0 },
  own: { ask: 0, auto: 0, yolo: 0, bypass: 0 },
  payment: { auto: 1, yolo: 1 },
};
const report: { passed: boolean; table: Record<string, Record<string, Asked[]>>; error?: string } = {
  passed: false,
  table: {},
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

writeFileSync(scriptsFile, JSON.stringify(SCRIPTS));
await installFakeAgent(fakeHermes, "hermes-script", { FAKE_SCRIPTS: scriptsFile, FAKE_GATES: root, FAKE_LOG: callLog });
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const automation = new ApprovalAutomation({
  path: join(userData, "approvals.json"),
  initial: { ...DEFAULT_APPROVAL_AUTOMATION_PREFERENCE, autoApproveOverrides: {} },
  knownAgentIds: () => store.list().map((agent) => agent.id),
});
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "dani",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  approvalAutomation: automation,
  credentials: {
    apiKey: () => null,
    customProviders: () => [],
    mcpServers: () => [],
    providerStateDirectory: join(userData, "provider-state"),
  },
});
const settings = createAgentAdminSettings({ agents, approvalAutomation: automation });

const asked: AgentApproval[] = [];
let answerError: unknown;
let decision: "accept" | "decline" = "decline";
agents.on("event", (event) => {
  if (event.type !== "approval") return;
  asked.push(event.approval);
  runCauseEffect(agents.respondToApproval({ requestId: event.approval.requestId, decision })).catch(
    (error: unknown) => {
      answerError = error;
    },
  );
});

async function idle(agentId: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const { deliveries } = agents.listQueue(agentId);
    if (
      deliveries.length > 0 &&
      deliveries.every(({ status }) => ["completed", "failed", "interrupted", "cancelled"].includes(status))
    )
      return;
    if (Date.now() > deadline) throw new Error("Timed out waiting for the turn to end.");
    await new Promise((done) => setTimeout(done, 25));
  }
}

async function createAgent(name: string) {
  const agent = await runCauseEffect(
    agents.createAgent({
      name,
      description: "Shows what each mode asks.",
      avatarSeed: "modes",
      avatarHue: null,
      initialMessage: "Start.",
      provider: "dani",
    }),
  );
  await idle(agent.id);
  return agent;
}

async function run(agentId: string, script: string, text = ""): Promise<{ asked: Asked[]; ran: boolean }> {
  asked.length = 0;
  const readCalls = async () => {
    const calls = await readJsonl<{ cwd: string; allowed: boolean }>(callLog);
    return calls.filter((call) => call.cwd === store.get(agentId)?.workspacePath);
  };
  const before = (await readCalls()).length;
  await runCauseEffect(agents.sendMessage({ agentId, text: `${text}Please run:${script}` }));
  await idle(agentId);
  assert.equal(answerError, undefined);
  const calls = (await readCalls()).slice(before);
  assert.equal(calls.length, SCRIPTS[script]?.filter((step) => "gated" in step).length, `${script}: each call ran.`);
  return {
    asked: asked.map(({ kind, command }) => ({ kind, command })),
    ran: calls.at(-1)?.allowed ?? false,
  };
}

async function joinedSettings(agentId: string, capabilities: string[]) {
  const url = new URL(AGENT_ADMIN_ROUTES.settings, "http://host.invalid");
  const request = new IncomingMessage(new Socket());
  request.method = "POST";
  request.url = url.pathname;
  request.push(JSON.stringify({ agentId }));
  request.push(null);
  let answer: unknown;
  const outcome = await routeAgentAdmin(
    {
      request,
      response: new ServerResponse(request),
      method: "POST",
      url,
      protocol: 10,
      capabilities: new Set(capabilities),
      member: {
        id: "owner",
        username: "owner",
        email: null,
        name: null,
        role: "owner",
        createdAt: "2026-12-24T00:00:00.000Z",
        disabled: false,
      },
      token: "",
      sessionId: "",
      sessionExpiresAt: "",
      fromChrome: false,
      agentLevel: () => "manage",
      json: (status, value) => {
        answer = AGENT_ADMIN_CODECS.get(url.pathname)?.response(status, value);
        return "handled";
      },
      empty: () => "handled",
    },
    { agents: settings },
    new Set(),
  );
  assert.equal(outcome, "handled");
  return decodeAgentAdminSettings(answer);
}

try {
  await runCauseEffect(agents.initialize());
  for (const provider of ["dani", "hermes", "claude"] as const)
    assert.deepEqual(agentModes(provider), ["plan", "ask", "auto", "yolo", "bypass"]);
  for (const provider of ["codex", "acp"] as const) assert.deepEqual(agentModes(provider), ["ask", "bypass"]);
  const agent = await createAgent("Modes");
  const other = await createAgent("Asks first");
  await runCauseEffect(settings.update(agentModeUpdate(other.id, "ask")));
  for (const mode of ["ask", "auto", "yolo", "bypass"] as const) {
    const saved = await runCauseEffect(settings.update(agentModeUpdate(agent.id, mode)));
    assert.equal(automation.mode(agent.id), mode);
    assert.equal(saved.autoApprove, mode === "bypass", `${mode}: only Full access is a grant.`);
    const row: Record<string, Asked[]> = {};
    report.table[mode] = row;
    for (const [script, expected] of Object.entries(EXPECTED)) {
      const count = expected[mode];
      if (count === undefined) continue;
      const result = await run(agent.id, script);
      row[script] = result.asked;
      assert.equal(result.asked.length, count, `${mode}, ${script}: the number of questions.`);
      assert.equal(result.ran, count === 0, `${mode}, ${script}: a declined call does not run.`);
    }
  }
  await runCauseEffect(settings.update(agentModeUpdate(agent.id, "yolo")));
  const known = await joinedSettings(agent.id, [AGENT_ADMIN_CAPABILITY, AGENT_ADMIN_MODE_CAPABILITY]);
  assert.equal(known.mode, "yolo", "A joined client can see that Always allow would give more than YOLO.");
  assert.equal(known.autoApprove, false);
  const earlier = await joinedSettings(agent.id, [AGENT_ADMIN_CAPABILITY]);
  assert.deepEqual(earlier, { access: "full", autoApprove: false, autoApproveLocked: false });
  const row: Record<string, Asked[]> = {};
  report.table["yolo, ask me first"] = row;
  for (const answer of ["decline", "accept"] as const) {
    decision = answer;
    for (const script of ["risky", "file"]) {
      const result = await run(agent.id, script, "Ask me first. ");
      row[`${script}, ${answer}`] = result.asked;
      assert.equal(result.asked.length, 1, `${script}: an ask-me-first rule gives one question in YOLO.`);
      assert.equal(result.ran, answer === "accept");
    }
  }
  decision = "decline";
  const daniStatus = () => agents.getStatus().providers?.find((status) => status.id === "dani");
  assert.equal(daniStatus()?.toolsUngated, undefined, "The gate sees the calls of the app's own Hermes home.");
  process.env.HERMES_HOME = join(root, "own-hermes");
  assert.equal(daniStatus()?.toolsUngated, true, "The gate sees no call of a Hermes home that the person set.");
  assert.deepEqual(agentModes("dani", daniStatus()?.toolsUngated), ["plan", "ask", "auto", "bypass"]);
  const ungated: Record<string, Asked[]> = {};
  report.table["yolo, HERMES_HOME of the person"] = ungated;
  for (const script of ["risky", "file"]) {
    ungated[script] = (await run(agent.id, script)).asked;
    assert.equal(ungated[script].length, 1, `${script}: YOLO works as Auto when the gate sees no call.`);
  }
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
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
