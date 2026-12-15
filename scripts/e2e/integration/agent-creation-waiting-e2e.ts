import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, type AgentEvent } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

// A profile whose hosted route cannot run, which is a fresh install before anyone signs in. The real
// AgentService is driven on a temporary database, with no Electron and no provider account.
const OUT = resolve(import.meta.dirname, "../../../.openbot-build/agent-creation-waiting-e2e");
const root = await mkdtemp(join(tmpdir(), "openbot-agent-waiting-"));
const userData = join(root, "user-data");
const home = join(root, "home");
process.env.HOME = home;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { OpenBotDatabase } = await import("../../../src/backend/openbot-database");

const report: {
  checks: { name: string; passed: boolean; detail?: unknown }[];
  passed: boolean;
  checkedAt?: string;
  error?: string;
} = { checks: [], passed: false };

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

const database = new OpenBotDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const service = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "codex",
  // Every provider is off except codex, and codex is folded into the Dani harness by the store, so
  // nothing this profile can run is available: the hosted route is what is missing.
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "codex"),
  finishCheck: true,
});
const events: AgentEvent[] = [];
service.on("event", (event) => events.push(event));

async function check(name: string, run: () => Promise<unknown>) {
  const detail = await run();
  report.checks.push({ name, passed: true, detail });
}

try {
  await runCauseEffect(service.initialize());

  await check("an agent is created while the hosted route cannot run", async () => {
    const agent = await runCauseEffect(
      service.createAgent({
        name: "Waiting",
        description: "Created before anyone signed in.",
        avatarSeed: "waiting",
        avatarHue: null,
        initialMessage: "Hello.",
      }),
    );
    assert.equal(agent.provider, "dani", "The agent is created on the Dani route.");
    assert.ok(store.get(agent.id), "The agent is in the store, not rolled back.");
    return { provider: agent.provider, model: agent.model };
  });

  await check("creation says why the agent is waiting", async () => {
    const agent = store.list().find((candidate) => candidate.name === "Waiting");
    assert.ok(agent, "The agent from the first check is still there.");
    const errors = events.filter(
      (event): event is Extract<AgentEvent, { type: "error" }> => event.type === "error",
    );
    const error = errors.find((candidate) => candidate.agentId === agent.id);
    assert.ok(error, "An error event carries the reason.");
    assert.equal(error.code, "provider_waiting", "The reason is the waiting one, not a failure.");
    assert.match(error.message, /Dani/, "The reason names the provider.");
    assert.ok(error.message.trim().length > 10, "The reason is a sentence, not a code.");
    return { code: error.code, message: error.message };
  });

  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(service.stop()).catch(() => {});
  report.checkedAt = new Date().toISOString();
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  for (const entry of report.checks) process.stdout.write(`PASS ${entry.name}\n`);
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
