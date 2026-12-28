import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { AgentSummary, AgentTask, AgentTasksSnapshot } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { developmentInstanceIdForWorktree } from "../../../src/main/development/development-profile";
import { seedDevelopmentState } from "../../dev/seed-dev-state";
import { ensureBenchAuthApi, signInBenchAccount } from "../../dev-automation/bench-auth";
import {
  FAKE_CODEX_APPROVAL_MARKER,
  FAKE_CODEX_FAILURE_MARKER,
  writeFakeCodex,
} from "../../dev-automation/bench-fake-codex";
import { type BenchApp, launchBenchApp } from "../../dev-automation/bench-launch";
import { verifyBrowserOwnership } from "../../dev-automation/cdp-client";
import { literal } from "../hosting/remote-perf-support";

const NAME = "sidebar-threads-e2e";
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".dani-build", NAME);
const HOME = join(OUT, "home");
const APP_DATA = join(HOME, ".config");
const INSTANCE_ID = developmentInstanceIdForWorktree(`${ROOT}#${NAME}`);
const WAIT_MS = 60_000;
const THREADS = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"].map((word) => `${word} thread`);
const FAILED = "Failed thread";
const RECENT = 4;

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
const agentButton = (page: Page, agent: SidebarAgent, state = "") =>
  sidebar(page).getByRole("button", {
    name: new RegExp(`^${literal(agent.name)}(?=[,. ]|$).*${literal(state)}`, "su"),
  });
const threadsName = (agent: SidebarAgent) => english("sidebar.threads.label", { name: agent.name });
const foldButton = (page: Page, agent: SidebarAgent, expanded: boolean) =>
  sidebar(page).getByRole("button", { name: threadsName(agent), exact: true, expanded });
const threadList = (page: Page, agent: SidebarAgent) =>
  sidebar(page).getByRole("list", { name: threadsName(agent), exact: true });
const threadButton = (list: Locator, title: string) =>
  list.getByRole("button", { name: new RegExp(`^${literal(title)}`, "u") });
const openTab = (page: Page, title: string) =>
  page.getByRole("tab", { name: new RegExp(`^${literal(title)}`, "u"), selected: true });
const sideTab = (page: Page, title: string) =>
  page
    .getByRole("tablist", { name: english("conversation.sidePanel.label"), exact: true })
    .getByRole("tab", { name: new RegExp(`^${literal(title)}`, "u") });

async function sidebarAgents(page: Page): Promise<SidebarAgent[]> {
  const ids = await sidebar(page)
    .locator(".sidebar-agent-item[data-chat-id]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-chat-id")));
  const agents = await agentCall<AgentSummary[]>(page, "listAgents");
  return ids.flatMap((id) => agents.find((agent) => agent.id === id) ?? []);
}

async function startThread(page: Page, agent: SidebarAgent, text: string, title: string): Promise<string> {
  const task = await agentCall<AgentTask>(page, "startTask", { agentId: agent.id, text });
  await agentCall<AgentTask>(page, "renameTask", { agentId: agent.id, taskId: task.id, title });
  return task.id;
}

async function runThread(
  page: Page,
  agent: SidebarAgent,
  title: string,
  outcome: "completed" | "failed" = "completed",
): Promise<void> {
  const text = outcome === "failed" ? FAKE_CODEX_FAILURE_MARKER : "Write a short text.";
  const id = await startThread(page, agent, `${text} ${title}`, title);
  await until(`the end of ${title}`, async () => {
    const { tasks } = await agentCall<AgentTasksSnapshot>(page, "listTasks", agent.id);
    return tasks.some((task) => task.id === id && task.state === "idle" && task.outcome === outcome) || null;
  });
}

const done: string[] = [];
function pass(step: string): void {
  done.push(step);
  logger.info(`Passed: ${step}`);
}

async function firstRun(page: Page): Promise<{ agent: SidebarAgent; other: SidebarAgent }> {
  const [agent, other] = await sidebarAgents(page);
  assert.ok(agent && other, "The seeded profile shows fewer than two agents.");
  await agentButton(page, other).click();
  await runThread(page, agent, FAILED, "failed");
  for (const title of THREADS) await runThread(page, agent, title);
  await threadList(page, other).waitFor({ timeout: WAIT_MS });
  const fold = sidebar(page).getByRole("button", { name: threadsName(agent), exact: true });
  assert.equal(await fold.count(), 0, "An agent that is not chosen shows its threads.");
  pass("Only the chosen agent shows its threads.");

  await agentButton(page, agent).click();
  const list = threadList(page, agent);
  for (const title of THREADS) await threadButton(list, title).waitFor({ timeout: WAIT_MS });
  await foldButton(page, agent, true).waitFor({ timeout: WAIT_MS });
  await list
    .getByRole("listitem")
    .first()
    .getByRole("button", { name: new RegExp(`^${literal(english("sidebar.agentMenu.newThread"))}`, "u") })
    .waitFor({ timeout: WAIT_MS });
  pass(
    "A click on the agent opens the list. The row for a new thread is first, and each unread thread is in the list.",
  );

  await agentButton(page, agent).click({ button: "right" });
  await page.getByRole("menuitem", { name: english("sidebar.agentMenu.markRead"), exact: true }).click();
  const more = list.getByRole("button", {
    name: english("sidebar.threads.more", { count: THREADS.length - RECENT }),
    exact: true,
  });
  await more.waitFor({ timeout: WAIT_MS });
  pass("Mark as read reads the threads too, and the list shows the 4 newest threads.");

  await threadButton(list, FAILED).waitFor({ timeout: WAIT_MS });
  pass("A failed thread stays in the list when it is older than the 4 newest threads.");

  const oldest = THREADS[0];
  const newest = THREADS.at(-1);
  assert.ok(oldest && newest);
  assert.equal(await threadButton(list, oldest).count(), 0, "The oldest thread is in the short list.");
  await more.click();
  await threadButton(list, oldest).waitFor({ timeout: WAIT_MS });
  await list.getByRole("button", { name: english("sidebar.threads.less"), exact: true }).click();
  pass("Show more shows each thread.");

  await threadButton(list, newest).click();
  await openTab(page, newest).waitFor({ timeout: WAIT_MS });
  await list.locator('[aria-current="page"]', { hasText: newest }).waitFor({ timeout: WAIT_MS });
  pass("A click opens the thread.");

  await threadButton(list, newest).click({ button: "right" });
  await page.getByRole("menuitem", { name: english("common.rename"), exact: true }).click();
  const field = list.getByRole("textbox", { name: english("conversation.threads.name"), exact: true });
  await field.fill("Renamed thread");
  await field.press("Enter");
  await threadButton(list, "Renamed thread").waitFor({ timeout: WAIT_MS });
  pass("Rename changes the title.");

  await threadButton(list, "Renamed thread").click({ button: "right" });
  await page.getByRole("menuitem", { name: english("conversation.threads.toSide"), exact: true }).click();
  await sideTab(page, "Renamed thread").waitFor({ timeout: WAIT_MS });
  pass("Open beside shows the thread in the side panel.");

  await foldButton(page, agent, true).click();
  await foldButton(page, agent, false).waitFor({ timeout: WAIT_MS });
  return { agent, other };
}

async function secondRun(page: Page, agent: SidebarAgent, other: SidebarAgent): Promise<void> {
  await agentButton(page, agent).click();
  await foldButton(page, agent, false).waitFor({ timeout: WAIT_MS });
  pass("The closed list stays closed after a restart.");

  const waiting = "Waiting thread";
  await startThread(page, other, `${FAKE_CODEX_APPROVAL_MARKER} List the files.`, waiting);
  const marked = agentButton(page, other, english("sidebar.state.waitingApproval"));
  await marked.waitFor({ timeout: WAIT_MS });
  pass("A side thread that waits marks its agent.");

  await marked.click();
  await openTab(page, waiting).waitFor({ timeout: WAIT_MS });
  pass("A click on the agent opens the thread that waits.");

  await threadButton(threadList(page, other), waiting).click({ button: "right" });
  await page.getByRole("menuitem", { name: english("conversation.threads.toSide"), exact: true }).click();
  const besideTab = sideTab(page, waiting);
  await besideTab.waitFor({ timeout: WAIT_MS });
  await marked.click();
  await pause();
  assert.equal(await besideTab.count(), 1, "A click on the agent moved a thread that was in view beside the chat.");
  await page
    .getByRole("button", { name: english("conversation.sidePanel.close"), exact: true })
    .first()
    .click();
  await besideTab.waitFor({ state: "hidden", timeout: WAIT_MS });
  await marked.click();
  await openTab(page, waiting).waitFor({ timeout: WAIT_MS });
  pass("A click on the agent opens a thread that waits in the closed side panel.");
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
  const codex = await writeFakeCodex(join(OUT, "codex"), { deltaMs: 5, deltas: 8 });
  const auth = await ensureBenchAuthApi(ROOT, OUT, logger);
  const environment = {
    ...codex.environment,
    HOME,
    XDG_CONFIG_HOME: APP_DATA,
    HERMES_HOME: join(HOME, ".hermes"),
    DANI_HERMES_ROOT: join(HOME, "hermes"),
    DANI_DEX_AUTH_API_URL: auth.url,
  };
  let session: Session | null = null;
  let failure: string | null = null;
  try {
    session = await start(environment);
    const { agent, other } = await firstRun(session.page);
    await session.page.screenshot({ path: join(OUT, "first-run.png") });
    await stop(session);
    session = null;
    session = await start(environment);
    await secondRun(session.page, agent, other);
    await session.page.screenshot({ path: join(OUT, "second-run.png") });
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
