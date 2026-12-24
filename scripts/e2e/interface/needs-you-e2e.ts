import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { AgentSummary, AgentTask } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { type Browser, chromium, type Page } from "playwright-core";
import { developmentInstanceIdForWorktree } from "../../../src/main/development/development-profile";
import { seedDevelopmentState } from "../../dev/seed-dev-state";
import { ensureBenchAuthApi, signInBenchAccount } from "../../dev-automation/bench-auth";
import { FAKE_CODEX_APPROVAL_MARKER, writeFakeCodex } from "../../dev-automation/bench-fake-codex";
import { type BenchApp, launchBenchApp } from "../../dev-automation/bench-launch";
import { verifyBrowserOwnership } from "../../dev-automation/cdp-client";
import { readJsonl } from "../../provider-fakes/host";
import { literal } from "../hosting/remote-perf-support";

const NAME = "needs-you-e2e";
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".dani-build", NAME);
const HOME = join(OUT, "home");
const APP_DATA = join(HOME, ".config");
const INSTANCE_ID = developmentInstanceIdForWorktree(`${ROOT}#${NAME}`);
const WAIT_MS = 60_000;
const THREAD = "Long thread";

const english = translateFor("en");
const logger = createDaniDexLogger(NAME);

interface Session {
  app: BenchApp;
  browser: Browser;
  page: Page;
}

type SidebarAgent = Pick<AgentSummary, "id" | "name">;

const pause = () => new Promise<void>((done) => setTimeout(done, 250));

async function until<T>(label: string, read: () => Promise<T | null>): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out: ${label}.`);
    await pause();
  }
}

function agentCall<T>(page: Page, method: string, input?: unknown): Promise<T> {
  return page.evaluate<T>(`window.daniDex.agent.${method}(${input === undefined ? "" : JSON.stringify(input)})`);
}

async function findPage(browser: Browser): Promise<Page | null> {
  for (const page of browser.contexts().flatMap((context) => context.pages())) {
    if (!page.url().startsWith("openbot-app://app/index.html") || page.url().includes("surface=")) continue;
    if ((await page.evaluate("typeof window.daniDex").catch(() => "")) === "object") return page;
  }
  return null;
}

async function start(environment: Record<string, string>): Promise<Session> {
  const app = await launchBenchApp({
    projectRoot: ROOT,
    instanceId: INSTANCE_ID,
    logger,
    environment,
    logPath: join(OUT, "app.log"),
  });
  try {
    const url = `http://127.0.0.1:${app.remoteDebuggingPort}`;
    await until("the debug port of the app", () =>
      fetch(`${url}/json/version`).then(
        (response) => response.ok || null,
        () => null,
      ),
    );
    const browser = await chromium.connectOverCDP(url);
    assert.ok(await verifyBrowserOwnership(browser, app.pid), "The debug port is not from the app of this run.");
    const page = await until("the app window", () => findPage(browser));
    await signInBenchAccount(page, logger);
    await page.locator(".sidebar-agent-item").first().waitFor({ timeout: WAIT_MS });
    return { app, browser, page };
  } catch (error) {
    await app.stop();
    throw error;
  }
}

async function stop(session: Session): Promise<void> {
  await session.browser.close().catch(() => undefined);
  await session.app.stop();
}

const sidebar = (page: Page) => page.locator(".sidebar");
const running = (count: number) => english("sidebar.runningNow.running", { count });
const needsYou = (count: number) => english("sidebar.runningNow.needsYou", { count });
const both = (jobs: number, requests: number) =>
  english("sidebar.runningNow.both", { running: running(jobs), waiting: needsYou(requests) });
const anyCount = [running(0), needsYou(0), needsYou(1)].map((words) => literal(words).replace(/\d/u, "\\d+\\+?"));
const anyPill = (page: Page) => sidebar(page).getByRole("button", { name: new RegExp(anyCount.join("|"), "u") });
const pill = (page: Page, name: string) => sidebar(page).getByRole("button", { name, exact: true });
const panel = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const openButton = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name: english("sidebar.runningNow.open", { name }), exact: true });
const button = (
  page: Page,
  key: "prompt.approval.allow" | "prompt.approval.deny" | "sidebar.runningNow.undo" | "sidebar.runningNow.seeAll",
) => page.getByRole("dialog").getByRole("button", { name: english(key), exact: true });

const waitingGroup = (page: Page) =>
  sidebar(page).getByRole("region", { name: english("sidebar.waiting.requests", { count: 1 }), exact: true });

function approvalDecisions(codexLog: string): Promise<string[]> {
  return until("the answer that the agent gets", async () => {
    const entries = await readJsonl<{ approvalAnswered?: string; decision?: string }>(codexLog);
    const decisions = entries.flatMap(({ approvalAnswered, decision }) =>
      approvalAnswered && decision ? [decision] : [],
    );
    return decisions.length > 0 ? decisions : null;
  });
}

async function sidebarAgents(page: Page): Promise<SidebarAgent[]> {
  const ids = await sidebar(page)
    .locator(".sidebar-agent-item[data-chat-id]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-chat-id")));
  const agents = await agentCall<AgentSummary[]>(page, "listAgents");
  return ids.flatMap((id) => agents.find((agent) => agent.id === id) ?? []);
}

const done: string[] = [];
function pass(step: string): void {
  done.push(step);
  logger.info(`Passed: ${step}`);
}

async function run(page: Page, codexLog: string): Promise<void> {
  const [first, second] = await sidebarAgents(page);
  assert.ok(first && second, "The seeded profile shows fewer than two agents.");
  assert.equal(await anyPill(page).count(), 0, "The pill shows without work.");
  pass("The pill is not there when nothing runs and nothing waits.");

  await agentCall(page, "sendMessage", { agentId: first.id, text: "Write a long text." });
  const task = await agentCall<AgentTask>(page, "startTask", { agentId: first.id, text: "Write a long text." });
  await agentCall<AgentTask>(page, "renameTask", { agentId: first.id, taskId: task.id, title: THREAD });
  await pill(page, running(2)).waitFor({ timeout: WAIT_MS });
  await agentCall(page, "sendMessage", { agentId: second.id, text: `${FAKE_CODEX_APPROVAL_MARKER} List the files.` });
  await pill(page, both(2, 1)).waitFor({ timeout: WAIT_MS });
  pass("The pill counts a chat and a thread that run, and one request.");

  await waitingGroup(page).getByText(second.name).first().waitFor({ timeout: WAIT_MS });
  pass("The Needs you group counts the request.");

  await pill(page, both(2, 1)).click();
  await panel(page, both(2, 1)).waitFor({ timeout: WAIT_MS });
  await page.screenshot({ path: join(OUT, "panel.png") });
  await openButton(page, THREAD).click();
  await page
    .getByRole("tab", { name: new RegExp(`^${literal(THREAD)}`, "u"), selected: true })
    .waitFor({ timeout: WAIT_MS });
  await panel(page, both(2, 1)).waitFor({ state: "hidden", timeout: WAIT_MS });
  pass("Open on a thread shows this thread and closes the panel.");

  await pill(page, both(2, 1)).click();
  await openButton(page, second.name).click();
  await waitingGroup(page).locator('[aria-pressed="true"]').waitFor({ timeout: WAIT_MS });
  pass("Open on a request shows the chat of the agent that asks.");

  const waitingRow = waitingGroup(page).getByRole("button", { name: new RegExp(`^${literal(second.name)}`, "u") });
  await waitingRow.click({ button: "right" });
  await page.getByRole("menuitem", { name: english("sidebar.pin"), exact: true }).click();
  await waitingRow.waitFor({ state: "hidden", timeout: WAIT_MS });
  await waitingGroup(page)
    .getByRole("heading", { name: english("sidebar.waiting.title"), exact: true })
    .waitFor({ timeout: WAIT_MS });
  pass("The Needs you group keeps its heading and count when only a pinned agent waits.");

  await pill(page, both(2, 1)).click();
  await button(page, "prompt.approval.deny").click();
  await button(page, "sidebar.runningNow.undo").click();
  await button(page, "prompt.approval.allow").click();
  await panel(page, running(3)).waitFor({ timeout: WAIT_MS });
  assert.deepEqual(await approvalDecisions(codexLog), ["accept"], "The answer before Undo reached the agent.");
  pass("Undo stops the first answer. Allow answers the request, and the agent runs again.");

  await button(page, "sidebar.runningNow.seeAll").click();
  await pill(page, running(3)).waitFor({ timeout: WAIT_MS });
  await page.screenshot({ path: join(OUT, "covered.png") });
  pass("The pill stays in view when the Threads page covers the sidebar.");
}

async function main(): Promise<void> {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(APP_DATA, { recursive: true });
  await seedDevelopmentState({
    homeDirectory: HOME,
    appDataRoot: APP_DATA,
    instanceId: INSTANCE_ID,
    agentModel: { provider: "codex", model: "gpt-5.5", reasoningEffort: "low" },
  });
  const codex = await writeFakeCodex(join(OUT, "codex"), { deltaMs: 500, deltas: 600 });
  const auth = await ensureBenchAuthApi(ROOT, OUT, logger);
  const environment = {
    ...codex.environment,
    HOME,
    XDG_CONFIG_HOME: APP_DATA,
    HERMES_HOME: join(HOME, ".hermes"),
    DANI_HERMES_ROOT: join(HOME, "hermes"),
    OPENBOT_AUTH_API_URL: auth.url,
  };
  let session: Session | null = null;
  let failure: string | null = null;
  try {
    session = await start(environment);
    await run(session.page, codex.logPath);
  } catch (error) {
    failure = error instanceof Error ? (error.stack ?? error.message) : String(error);
    await session?.page.screenshot({ path: join(OUT, "failure.png") }).catch(() => undefined);
    throw error;
  } finally {
    if (session) await stop(session);
    await auth.stop();
    const report = { createdAt: new Date().toISOString(), passed: failure === null, steps: done, failure };
    await writeFile(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    logger.info(`Report: ${join(OUT, "report.json")}`);
  }
}

await main();
