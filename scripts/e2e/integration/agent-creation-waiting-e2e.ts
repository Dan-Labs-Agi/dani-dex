import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, type AgentEvent } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/agent-creation-waiting-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-agent-waiting-"));
const home = join(root, "home");
process.env.HOME = home;
process.env.DANI_DEX_HERMES_PATH = join(root, "no-hermes");
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { DANI_WAIT_ROUTE } = await import("../../../src/backend/agent/providers/model-tools");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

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

async function createWhileWaiting(preferredProvider: "dani" | "grok") {
  const profile = join(root, preferredProvider);
  const userData = join(profile, "user-data");
  const database = new DaniDexDatabase(userData);
  const store = new AgentStore(userData, join(profile, "home"), database);
  const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
  const service = new AgentService({
    store,
    mailbox,
    browser,
    preferredProvider,
    offProviders: AGENT_PROVIDERS.filter((provider) => provider !== preferredProvider),
    finishCheck: true,
  });
  const errors: Extract<AgentEvent, { type: "error" }>[] = [];
  service.on("event", (event) => {
    if (event.type === "error") errors.push(event);
  });
  try {
    await runCauseEffect(service.initialize());
    const agent = await runCauseEffect(
      service.createAgent({
        name: "Waiting",
        description: "Created before anyone signed in.",
        avatarSeed: "waiting",
        avatarHue: null,
        initialMessage: "Hello.",
      }),
    );
    assert.ok(store.get(agent.id), "The agent is in the store, not rolled back.");
    assert.equal(agent.provider, DANI_WAIT_ROUTE.provider, "The agent is created on the Dani route.");
    assert.equal(agent.model, DANI_WAIT_ROUTE.model, "The agent has the model of the Dani route.");
    return {
      route: { provider: agent.provider, model: agent.model },
      daniState: service.getStatus().providers?.find((provider) => provider.id === "dani")?.state,
      reasons: errors.filter((error) => error.agentId === agent.id),
    };
  } finally {
    await runCauseEffect(service.stop()).catch(() => {});
    database.close();
  }
}

async function check(name: string, run: () => Promise<unknown>) {
  const detail = await run();
  report.checks.push({ name, passed: true, detail });
}

try {
  await check("an agent waits on the Dani route with no error while Dani is chosen and not installed", async () => {
    const { route, daniState, reasons } = await createWhileWaiting("dani");
    assert.equal(daniState, "not-installed", "Dani cannot run in this profile.");
    assert.deepEqual(reasons, [], "The message box shows the setup of Dani, so the service sends no reason.");
    return { route, daniState };
  });

  await check("an agent moves to the Dani route with a reason while Grok is chosen and cannot run", async () => {
    const { route, reasons } = await createWhileWaiting("grok");
    const [reason] = reasons;
    assert.ok(reason, "An error event carries the reason.");
    assert.equal(reason.code, "provider_waiting", "The reason is the waiting one, not a failure.");
    assert.match(reason.message, /not connected/, "The reason says that a provider is not connected.");
    return { route, code: reason.code, message: reason.message };
  });

  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  report.checkedAt = new Date().toISOString();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  for (const entry of report.checks) process.stdout.write(`PASS ${entry.name}\n`);
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
