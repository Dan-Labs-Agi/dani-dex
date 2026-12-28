import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { AgentSummary, AgentTask, AgentTasksSnapshot } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { type Browser, chromium, type Page } from "playwright-core";
import { developmentInstanceIdForWorktree } from "../../../src/main/development/development-profile";
import type { Absence, LastLook } from "../../../src/renderer/src/features/away/away-time";
import { LAST_LOOK_STORAGE_KEY } from "../../../src/renderer/src/layout-constants";
import { seedDevelopmentState } from "../../dev/seed-dev-state";
import { ensureBenchAuthApi, signInBenchAccount } from "../../dev-automation/bench-auth";
import { FAKE_CODEX_APPROVAL_MARKER, writeFakeCodex } from "../../dev-automation/bench-fake-codex";
import { type BenchApp, launchBenchApp } from "../../dev-automation/bench-launch";
import { verifyBrowserOwnership } from "../../dev-automation/cdp-client";
import { literal } from "../hosting/remote-perf-support";

const NAME = "away-card-e2e";
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".dani-build", NAME);
const HOME = join(OUT, "home");
const APP_DATA = join(HOME, ".config");
const INSTANCE_ID = developmentInstanceIdForWorktree(`${ROOT}#${NAME}`);
const WAIT_MS = 60_000;
const MINUTE_MS = 60_000;
const THREAD = "Finished thread";

const english = translateFor("en");
const logger = createDaniDexLogger(NAME);

interface Session {
  app: BenchApp;
  browser: Browser;
  page: Page;
}

const pause = (milliseconds: number) => new Promise<void>((done) => setTimeout(done, milliseconds));

async function until<T>(label: string, read: () => Promise<T | null>): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out: ${label}.`);
    await pause(250);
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
const card = (page: Page) => sidebar(page).getByRole("region", { name: english("sidebar.away.title"), exact: true });
const needsYou = (count: number) => english("sidebar.runningNow.needsYou", { count });
const pill = (page: Page, count: number) => sidebar(page).getByRole("button", { name: needsYou(count), exact: true });
const cardButton = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });

async function sidebarAgents(page: Page): Promise<Pick<AgentSummary, "id" | "name">[]> {
  const ids = await sidebar(page)
    .locator(".sidebar-agent-item[data-chat-id]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-chat-id")));
  const agents = await agentCall<AgentSummary[]>(page, "listAgents");
  return ids.flatMap((id) => agents.find((agent) => agent.id === id) ?? []);
}

const absencesOf = (look: LastLook): Absence[] => Object.values(look.servers).flatMap(({ absence }) => absence ?? []);

const storedLook = (page: Page) =>
  page.evaluate<LastLook | null, string>(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "null"),
    LAST_LOOK_STORAGE_KEY,
  );

function untilLook(page: Page, label: string, wanted: (look: LastLook) => boolean): Promise<LastLook> {
  return until(label, async () => {
    const look = await storedLook(page);
    return look && wanted(look) ? look : null;
  });
}

async function lookOfLoadedApp(page: Page): Promise<LastLook> {
  await page.evaluate((key) => {
    const stored: LastLook | null = JSON.parse(window.localStorage.getItem(key) ?? "null");
    if (!stored) return;
    for (const server of Object.values(stored.servers)) server.known = [];
    window.localStorage.setItem(key, JSON.stringify(stored));
  }, LAST_LOOK_STORAGE_KEY);
  return until("a look of the app that knows the open request", async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    const look = await storedLook(page);
    return look && Object.values(look.servers).some(({ known }) => known.length > 0) ? look : null;
  });
}

async function focusAfter(page: Page, awayMs: number, record: "new" | "kept"): Promise<LastLook> {
  const focusedAt = await page.evaluate(
    ({ key, away, fresh }) => {
      window.dispatchEvent(new Event("blur"));
      const stored: LastLook = JSON.parse(window.localStorage.getItem(key) ?? "null");
      const now = Date.now();
      const servers = fresh
        ? Object.fromEntries(Object.keys(stored.servers).map((id) => [id, { known: [] }]))
        : stored.servers;
      window.localStorage.setItem(key, JSON.stringify({ seenAt: now - away, servers }));
      window.dispatchEvent(new Event("focus"));
      return now;
    },
    { key: LAST_LOOK_STORAGE_KEY, away: awayMs, fresh: record === "new" },
  );
  return untilLook(page, "the look after the focus", (look) => look.seenAt >= focusedAt);
}

async function expectOneWaitsAndOneIsDone(page: Page): Promise<void> {
  const expected = [needsYou(1), english("sidebar.away.done", { count: 1 })].join("\n");
  await until("the card with one request and one finished thread", async () => {
    const words = await card(page).getByRole("status").locator("span").allInnerTexts();
    return words.join("\n") === expected || null;
  });
}

async function reload(page: Page): Promise<void> {
  await page.reload();
  await page.locator(".sidebar-agent-item").first().waitFor({ timeout: WAIT_MS });
}

const done: string[] = [];
function pass(step: string): void {
  done.push(step);
  logger.info(`Passed: ${step}`);
}

async function run(page: Page): Promise<void> {
  const [first, second] = await sidebarAgents(page);
  assert.ok(first && second, "The seeded profile shows fewer than two agents.");

  const task = await agentCall<AgentTask>(page, "startTask", { agentId: first.id, text: "Write a short text." });
  await agentCall<AgentTask>(page, "renameTask", { agentId: first.id, taskId: task.id, title: THREAD });
  await agentCall(page, "sendMessage", { agentId: second.id, text: `${FAKE_CODEX_APPROVAL_MARKER} List the files.` });
  await until("the end of the thread", async () => {
    const { tasks } = await agentCall<AgentTasksSnapshot>(page, "listTasks", first.id);
    return (
      tasks.some(({ id, state, outcome }) => id === task.id && state === "idle" && outcome === "completed") || null
    );
  });
  await pill(page, 1).waitFor({ timeout: WAIT_MS });
  await lookOfLoadedApp(page);

  assert.deepEqual(absencesOf(await focusAfter(page, 20 * MINUTE_MS, "new")), [], "20 minutes count as an absence.");
  assert.equal(await card(page).count(), 0, "The card shows after 20 minutes.");
  pass("The card does not come after less than 30 minutes.");

  const focused = "document.activeElement?.outerHTML ?? ''";
  const before = await page.evaluate<string>(focused);
  await focusAfter(page, 35 * MINUTE_MS, "new");
  await expectOneWaitsAndOneIsDone(page);
  assert.equal(await page.evaluate<string>(focused), before, "The card moved the keyboard focus.");
  await page.screenshot({ path: join(OUT, "card.png") });
  pass("After 35 minutes the card counts one request and one finished thread, and the focus stays.");

  const fixed = await untilLook(page, "the fixed list", (look) => absencesOf(look).some((absence) => absence.fixed));
  await reload(page);
  await expectOneWaitsAndOneIsDone(page);
  pass("The card is still there after a reload.");

  await cardButton(page, english("sidebar.away.decideOn", { name: second.name })).click();
  await page.getByRole("dialog", { name: needsYou(1), exact: true }).waitFor({ timeout: WAIT_MS });
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: needsYou(1), exact: true }).waitFor({ state: "hidden", timeout: WAIT_MS });
  pass("Decide opens the answers of the Running now panel.");

  await cardButton(page, english("sidebar.runningNow.open", { name: THREAD })).click();
  await page
    .getByRole("tab", { name: new RegExp(`^${literal(THREAD)}`, "u"), selected: true })
    .waitFor({ timeout: WAIT_MS });
  pass("Open shows the finished thread.");

  const again = `${FAKE_CODEX_APPROVAL_MARKER} List the files again.`;
  await agentCall(page, "sendMessage", { agentId: first.id, taskId: task.id, text: again });
  await pill(page, 2).waitFor({ timeout: WAIT_MS });
  await expectOneWaitsAndOneIsDone(page);
  pass("A new request of the finished thread does not change the rows.");

  const secondAbsences = absencesOf(await focusAfter(page, 35 * MINUTE_MS, "kept"));
  const firstEnd = Math.max(...absencesOf(fixed).map((absence) => absence.until));
  assert.ok(
    secondAbsences.some((absence) => absence.until > firstEnd),
    "The second gap is not an absence.",
  );
  await expectOneWaitsAndOneIsDone(page);
  pass("A second absence before Got it keeps the rows.");

  await cardButton(page, english("sidebar.away.close")).click();
  await card(page).waitFor({ state: "hidden", timeout: WAIT_MS });
  await reload(page);
  assert.deepEqual(absencesOf(await lookOfLoadedApp(page)), [], "The absence is still stored after Got it.");
  assert.equal(await card(page).count(), 0, "The card came back after Got it and a reload.");
  pass("Got it closes the card, and a reload does not bring it back.");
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
  const codex = await writeFakeCodex(join(OUT, "codex"), { deltaMs: 50, deltas: 4 });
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
    await run(session.page);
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
