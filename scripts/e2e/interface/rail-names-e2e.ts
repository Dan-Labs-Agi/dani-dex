import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { type Browser, chromium, type Page } from "playwright-core";
import { developmentInstanceIdForWorktree } from "../../../src/main/development/development-profile";
import { SIDEBAR_FORM_STORAGE_KEY } from "../../../src/renderer/src/layout-constants";
import { seedDevelopmentState } from "../../dev/seed-dev-state";
import { ensureBenchAuthApi, signInBenchAccount } from "../../dev-automation/bench-auth";
import { writeFakeCodex } from "../../dev-automation/bench-fake-codex";
import { type BenchApp, launchBenchApp } from "../../dev-automation/bench-launch";
import { verifyBrowserOwnership } from "../../dev-automation/cdp-client";

const NAME = "rail-names-e2e";
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".dani-build", NAME);
const HOME = join(OUT, "home");
const APP_DATA = join(HOME, ".config");
const INSTANCE_ID = developmentInstanceIdForWorktree(`${ROOT}#${NAME}`);
const WAIT_MS = 60_000;
const LARGE = { width: 1400, height: 1000 };
const NARROW = { width: 1000, height: 1000 };
const LOW = { width: 1400, height: 480 };
const HEIGHT_STEP = 10;
const SETTLE_MS = 200;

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

const rail = (page: Page) => page.getByRole("navigation", { name: english("app.rail.label"), exact: true });
const railButton = (page: Page, name: string) => rail(page).getByRole("button", { name, exact: true });
const railName = (page: Page, name: string) => rail(page).getByText(name, { exact: true });
const namesSwitch = (page: Page) =>
  page.getByRole("switch", { name: english("settings.iconNames.title"), exact: true });

const PAGES = [
  english("app.rail.agents"),
  english("app.rail.tasks"),
  english("app.rail.schedule"),
  english("app.rail.workflows"),
  english("app.rail.usage"),
  english("app.rail.marketplace"),
  english("app.help.label"),
  english("app.rail.settings"),
  english("app.rail.more"),
];

async function expectNames(page: Page, shown: boolean): Promise<void> {
  for (const name of PAGES) {
    await railName(page, name).waitFor({ state: shown ? "visible" : "hidden", timeout: WAIT_MS });
    assert.ok(await railButton(page, name).isVisible(), `The rail has no button for ${name}.`);
  }
}

async function expectWholeNames(page: Page): Promise<void> {
  for (const name of PAGES) {
    const cut = await railName(page, name).evaluate((element) => element.scrollWidth > element.clientWidth);
    assert.equal(cut, false, `The name ${name} is cut.`);
  }
}

async function expectOneColumn(page: Page): Promise<void> {
  const layout = await rail(page).evaluate((nav) => {
    const centre = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.left + box.width / 2;
    };
    const style = getComputedStyle(nav);
    return {
      centre: centre(nav),
      inside: nav.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight),
      buttons: [...nav.querySelectorAll("button")].map((button) => {
        const named = button.querySelector(".window-rail-name") !== null;
        return {
          label: button.getAttribute("aria-label"),
          width: button.getBoundingClientRect().width,
          named,
          middle: centre((named && button.firstElementChild) || button),
        };
      }),
    };
  });
  assert.ok(layout.buttons.length > PAGES.length, "The rail has no server button.");
  for (const { label, width, named, middle } of layout.buttons) {
    assert.ok(Math.abs(middle - layout.centre) <= 1, `${label} is not in the centre of the rail.`);
    if (named) assert.ok(Math.abs(width - layout.inside) <= 1, `The button ${label} does not have the full width.`);
  }
}

async function expectServerName(page: Page): Promise<void> {
  const server = rail(page).locator(".window-rail-server .window-rail-name");
  const name = await server.evaluate((element) => ({
    text: element.textContent,
    width: element.clientWidth,
    room: element.parentElement?.clientWidth ?? 0,
  }));
  assert.ok(name.text, "The server button has no name.");
  assert.ok(name.width >= name.room - 8, `The server name has only ${name.width} of ${name.room} px.`);
}

async function lowestHeightWithNames(page: Page): Promise<number> {
  for (let height = LARGE.height; height >= LOW.height; height -= HEIGHT_STEP) {
    await page.setViewportSize({ width: LARGE.width, height });
    await pause(SETTLE_MS);
    if (!(await railName(page, english("app.rail.agents")).isVisible())) return height + HEIGHT_STEP;
  }
  throw new Error("A low window shows the names.");
}

async function openNamesSetting(page: Page): Promise<void> {
  await railButton(page, english("app.rail.settings")).click();
  const title = english("settings.iconNames.title");
  await page.getByRole("searchbox", { name: english("app.settingsPage.search"), exact: true }).fill(title);
  const result = page
    .getByRole("list", { name: english("app.settingsPage.results"), exact: true })
    .getByRole("button", { name: new RegExp(`${title}$`, "u") });
  await result.or(namesSwitch(page)).first().waitFor({ timeout: WAIT_MS });
  if (await result.isVisible()) await result.click();
  await namesSwitch(page).waitFor({ timeout: WAIT_MS });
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
  await page.setViewportSize(LARGE);
  await page.evaluate((key) => window.localStorage.setItem(key, "rail"), SIDEBAR_FORM_STORAGE_KEY);
  await reload(page);
  await expectNames(page, true);
  await expectWholeNames(page);
  await page.screenshot({ path: join(OUT, "names.png") });
  pass("A large window shows each page name in full.");

  await expectOneColumn(page);
  await expectServerName(page);
  pass("The icons are in one column, and the server name can be read.");

  await page.setViewportSize(NARROW);
  await expectNames(page, false);
  await page.screenshot({ path: join(OUT, "narrow.png") });
  pass("A narrow window shows only the icons.");

  await page.setViewportSize(LARGE);
  await expectNames(page, true);
  await page.setViewportSize(LOW);
  await expectNames(page, false);
  await page.screenshot({ path: join(OUT, "low.png") });
  await page.setViewportSize(LARGE);
  await expectNames(page, true);
  pass("A low window shows only the icons, and the names come back.");

  const tight = { width: LARGE.width, height: await lowestHeightWithNames(page) };
  await page.setViewportSize(tight);
  await expectNames(page, true);
  await page.setViewportSize({ width: NARROW.width, height: tight.height });
  await expectNames(page, false);
  await page.setViewportSize(tight);
  await expectNames(page, true);
  await page.setViewportSize(LARGE);
  pass("At the lowest height for the names, they come back from a lower and from a narrower window.");

  await openNamesSetting(page);
  assert.ok(await namesSwitch(page).isChecked(), "The names are not on by default.");
  await namesSwitch(page).press("Space");
  await expectNames(page, false);
  pass("The search of Settings finds the switch, and the switch hides the names.");

  await reload(page);
  await expectNames(page, false);
  pass("The names stay off after a reload.");

  await openNamesSetting(page);
  await namesSwitch(page).press("Space");
  await expectNames(page, true);
  pass("The switch shows the names again.");

  await page.setViewportSize(tight);
  await namesSwitch(page).press("Space");
  await expectNames(page, false);
  await namesSwitch(page).press("Space");
  await expectNames(page, true);
  pass("The switch also shows the names again at the lowest height for them.");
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
    OPENBOT_AUTH_API_URL: auth.url,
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
