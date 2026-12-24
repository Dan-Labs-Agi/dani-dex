import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_APP_APPEARANCE } from "@dani-dex/contracts/app-appearance";
import type { AppAppearance, DaniDexDesktopApi } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import type { Page } from "playwright-core";
import { assertMutationAllowed, connectToDevApp } from "../../dev-automation/cdp-client";
import { readDevInstanceRecords } from "../../dev-automation/instance-registry";

declare global {
  interface Window {
    daniDex: DaniDexDesktopApi;
  }
}

const OUT = resolve(import.meta.dirname, "../../../.dani-build/settings-rows-e2e");
const SETTINGS_TABS_URL = "/src/features/settings/settings-tabs.ts";
const t = translateFor("en");

const STATE_ROWS: ReadonlySet<string> = new Set([
  "app.rail.credits",
  "computerUse.permissions.title",
  "settings.chatColor.title",
  "settings.iconNames.title",
  "settings.keepAwake.title",
  "settings.keepAwakeOnBattery.title",
  "settings.keepRunning.title",
  "settings.launchAtLogin.title",
  "settings.mobileConnect.link.title",
  "settings.mobileConnect.phones.add",
  "settings.mobileConnect.phones.title",
  "settings.mobileConnect.route.title",
  "settings.notch.servers.title",
  "settings.profile.email.title",
  "settings.profile.sessions.title",
  "settings.quitGuard.title",
  "settings.testNotification.title",
  "settings.updates.allowRemote.title",
  "settings.updates.autoDownload.title",
  "settings.updates.autoInstall.title",
  "settings.updates.idleRestart.title",
  "settings.updates.managed.title",
  "settings.updates.track.title",
  "settings.voice.speech.codexLive.title",
  "usage.breakdown.title",
  "usage.costAndTokens",
  "usage.limits.title",
  "usage.totals.title",
]);

const SEARCHES: readonly { query: string; row: string }[] = [
  { query: "wallpaper", row: "settings.chatBackdrop.title" },
  { query: "bigger text", row: "settings.interfaceSize.title" },
  { query: "mute", row: "settings.notifications.whatYouHear" },
  { query: "microphone", row: "settings.voice.dictation.section" },
  { query: "langauge", row: "settings.language.title" },
];

const USAGE_SEARCHES = ["usage", "limits", "cost", "tokens", "reset", "credits"];

const NO_OFFER = [
  "bypass",
  "sign out",
  "delete server",
  "computer use",
  "this computer",
  "automatic updates",
  "auto",
  "flight",
  "quiet on",
  "do not disturb on",
  "sleep off",
  "stop sleep",
];
const RESET_THEME = t("settings.home.resetOne", {
  name: t("settings.appearance.theme.title"),
  value: t(`settings.appearance.theme.${DEFAULT_APP_APPEARANCE}`),
});

interface TabRows {
  tab: string;
  rows: string[];
}

const instances = readDevInstanceRecords().filter(
  (record) => record.service === "app" && resolve(record.projectRoot) === resolve(process.cwd()),
);
assert.equal(instances.length, 1, "Start one dev app for this worktree first.");
const instance = instances[0];
assert.ok(instance);
assertMutationAllowed({
  command: "settings-rows-e2e",
  allowMutations: process.argv.includes("--allow-mutations"),
  instanceNamed: true,
  target: instance.instanceId,
});
const logger = createDaniDexLogger("settings-rows-e2e");
const session = await connectToDevApp(instance.remoteDebuggingPort, logger, {
  expectedRendererPort: instance.rendererPort,
  ownerPid: instance.pid,
});

function searchField(page: Page) {
  return page.getByRole("searchbox", { name: t("app.settingsPage.search") });
}

function row(page: Page, anchor: string) {
  return page.locator(`.settings-page-content [data-settings-row="${anchor}"]`);
}

async function openSettings(page: Page) {
  const title = page.getByRole("heading", { level: 1, name: t("app.settingsPage.title"), exact: true });
  if (await title.isVisible()) {
    await title.focus();
    await page.keyboard.press("Escape");
    if (await title.isVisible()) await page.keyboard.press("Escape");
    await title.waitFor({ state: "hidden" });
  }
  await page
    .locator(".window-rail-button")
    .and(page.getByRole("button", { name: new RegExp(`^${t("app.rail.settings")}(?:\\.|$)`, "u") }))
    .click();
  await title.waitFor();
  const tasks = page.getByRole("list", { name: t("settings.home.tasks") });
  for (const task of [t("settings.task.looks.title"), t("settings.task.quiet.title")])
    await tasks.getByRole("button", { name: new RegExp(`^${task}\\s*\\S`, "u") }).waitFor();
}

async function changedSettings(page: Page): Promise<string[]> {
  return page
    .getByRole("region", { name: t("settings.home.changed"), exact: true })
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent ?? ""));
}

async function declaredRows(page: Page): Promise<TabRows[]> {
  return page.evaluate<TabRows[]>(
    `import(${JSON.stringify(SETTINGS_TABS_URL)}).then((tabs) => tabs.navItems.map((item) => ({
      tab: item.value,
      rows: item.rows
        .filter((entry) => tabs.settingsRowShown(entry, ${JSON.stringify(process.platform)}))
        .map((entry) => entry.anchor ?? entry.titleKey),
    })))`,
  );
}

async function savedTheme(page: Page): Promise<AppAppearance> {
  return (await page.evaluate(() => window.daniDex.getAppAppearancePreference())).appearance;
}

async function themeBecomes(page: Page, theme: AppAppearance): Promise<boolean> {
  return page.evaluate(async (wanted) => {
    const deadline = Date.now() + 5_000;
    while ((await window.daniDex.getAppAppearancePreference()).appearance !== wanted) {
      if (Date.now() > deadline) return false;
      await new Promise((done) => setTimeout(done, 100));
    }
    return true;
  }, theme);
}

async function appears(page: Page, anchor: string): Promise<boolean> {
  return row(page, anchor)
    .first()
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(
      () => true,
      () => false,
    );
}

async function openAllSettings(page: Page) {
  await openSettings(page);
  await page.getByRole("button", { name: t("settings.home.all"), exact: true }).click();
}

mkdirSync(OUT, { recursive: true });
const page = session.page;
page.setDefaultTimeout(15_000);
const failures: string[] = [];
const absent: string[] = [];
let shown = 0;
let before: string[] = [];
const theme = await savedTheme(page);
try {
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en", "Set the app language to English.");
  await openSettings(page);
  if (!(await searchField(page).evaluate((field) => field === document.activeElement)))
    failures.push("The search field does not have the focus when the settings open.");
  before = await changedSettings(page);
  assert.ok(!before.includes(RESET_THEME), "Set the theme to its default value first.");

  for (const { tab, rows } of await declaredRows(page)) {
    await openAllSettings(page);
    const trigger = page.locator(`.settings-page-sections [role="tab"][data-key="${tab}"]`);
    if ((await trigger.count()) === 0) {
      absent.push(tab);
      continue;
    }
    await trigger.click();
    await page.locator(`.settings-page-content .settings-modal-tab-panel[data-tab="${tab}"]`).waitFor();
    for (const anchor of rows.filter((entry) => !STATE_ROWS.has(entry))) {
      if (await appears(page, anchor)) shown += 1;
      else failures.push(`The row ${anchor} is not on the page ${tab}.`);
    }
    for (const anchor of rows.filter((entry) => STATE_ROWS.has(entry))) {
      if (await row(page, anchor).first().isVisible()) shown += 1;
      else absent.push(anchor);
    }
  }

  for (const { query, row: anchor } of SEARCHES) {
    await openSettings(page);
    await searchField(page).fill(query);
    if (!(await appears(page, anchor))) failures.push(`The search for "${query}" does not show ${anchor}.`);
  }

  const usagePage = t("usage.panel.title");
  for (const query of USAGE_SEARCHES) {
    await openSettings(page);
    await searchField(page).fill(query);
    const link = page.locator("button.settings-page-result").filter({ hasText: usagePage }).first();
    if (
      !(await link.waitFor({ timeout: 5_000 }).then(
        () => true,
        () => false,
      ))
    ) {
      failures.push(`The search for "${query}" does not show ${usagePage}.`);
      continue;
    }
    await link.click();
    await page.locator('.settings-page-content .settings-modal-tab-panel[data-tab="usage"] .agent-usage').waitFor();
  }

  await openSettings(page);
  for (const query of NO_OFFER) {
    await searchField(page).fill(query);
    await page.locator(".settings-page-content .settings-page-intro").waitFor();
    if ((await page.locator("button.settings-page-offer").count()) > 0)
      failures.push(`The search offers to set a value for "${query}".`);
  }

  await openSettings(page);
  await searchField(page).fill("light");
  await page.locator("button.settings-page-offer").waitFor();
  await searchField(page).press("Enter");
  await page.getByRole("button", { name: t("settings.home.undo"), exact: true }).waitFor();
  if (!(await themeBecomes(page, "light"))) failures.push("Enter did not set the theme.");
  await openSettings(page);
  const resetTheme = page.getByRole("button", { name: RESET_THEME, exact: true });
  await resetTheme.click();
  await resetTheme.waitFor({ state: "detached" });
  if (!(await themeBecomes(page, theme))) failures.push("Reset did not put the default theme back.");
  const after = await changedSettings(page);
  if (after.join() !== before.join()) failures.push(`Reset left other changes: ${after.join(", ")}.`);
} finally {
  if ((await savedTheme(page)) !== theme)
    await page.evaluate((appearance) => window.daniDex.setAppAppearancePreference({ appearance }), theme);
  await session.close();
}

writeFileSync(
  resolve(OUT, "report.json"),
  `${JSON.stringify({ changedAtStart: before, shown, absent, failures }, null, 2)}\n`,
);
logger.info(`${shown} rows shown, ${absent.length} not present in this state`);
if (failures.length > 0) {
  logger.error("the settings rows are not complete", failures);
  process.exitCode = 1;
}
