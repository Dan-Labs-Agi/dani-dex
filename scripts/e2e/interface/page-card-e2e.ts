import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import type { Locator } from "playwright-core";
import { assertMutationAllowed, connectToDevApp } from "../../dev-automation/cdp-client";
import { readDevInstanceRecords } from "../../dev-automation/instance-registry";
import { accountButton, openSettings } from "../../dev-automation/open-settings";

const OUT = resolve(".dani-build/page-card-e2e");
const DRAFT = "Text that waits below the card";
const t = translateFor("en");
const logger = createDaniDexLogger("page-card-e2e");

const instance = readDevInstanceRecords().find(
  (record) => record.service === "app" && resolve(record.projectRoot) === resolve(process.cwd()),
);
assert.ok(instance, "Start this checkout's dev app with bun run dev.");
assertMutationAllowed({
  command: "page-card-e2e",
  allowMutations: process.argv.includes("--allow-mutations"),
  instanceNamed: true,
  target: instance.instanceId,
});
const session = await connectToDevApp(instance.remoteDebuggingPort, logger, {
  expectedRendererPort: instance.rendererPort,
  ownerPid: instance.pid,
});
const page = session.page;
page.setDefaultTimeout(15_000);

const card = page.locator(".window-page-card");
const dialog = (title: string) => page.getByRole("dialog", { name: title, exact: true }).and(card);
const veil = page.locator(".window-page-veil");
const chatList = page.getByRole("navigation", { name: t("sidebar.nav.label"), exact: true });
const pageButton = (name: RegExp) =>
  page.locator(".window-rail-button").and(page.getByRole("button", { name })).first();
const usageButton = pageButton(/^Usage$|Open usage$/u);
const marketplaceButton = pageButton(new RegExp(`^${t("app.rail.marketplace")}$`, "u"));
const pages = [
  {
    name: "settings",
    title: t("app.settingsPage.title"),
    trigger: accountButton(page),
    open: () => openSettings(page),
    heading: page.getByRole("heading", { level: 1, name: t("app.settingsPage.title"), exact: true }),
  },
  {
    name: "usage",
    title: t("app.settingsPage.title"),
    trigger: usageButton,
    open: () => usageButton.click(),
    heading: page.getByRole("region", { name: t("usage.panel.label"), exact: true }),
  },
  {
    name: "marketplace",
    title: t("marketplace.title"),
    trigger: marketplaceButton,
    open: () => marketplaceButton.click(),
    heading: page.getByRole("region", { name: t("marketplace.title"), exact: true }),
  },
] as const;

async function clickVeil(): Promise<void> {
  const box = await veil.boundingBox();
  assert.ok(box);
  await veil.click({ position: { x: box.width / 2, y: box.height - 3 } });
}

async function clickBehind(target: Locator): Promise<void> {
  const box = await target.boundingBox();
  assert.ok(box);
  const point = { x: box.x + Math.min(box.width / 2, 10), y: box.y + box.height / 2 };
  assert.equal(
    await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className, point),
    "window-page-veil",
    "The veil does not cover the left side of the window.",
  );
  await page.mouse.click(point.x, point.y);
}

async function cardIsCentred(name: string): Promise<void> {
  await card.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
  const [inner, outer, size] = [
    await card.boundingBox(),
    await veil.boundingBox(),
    await page.evaluate(() => ({ width: innerWidth, height: innerHeight })),
  ];
  assert.ok(inner && outer);
  assert.deepEqual(outer, { x: 0, y: 0, ...size }, `The veil of ${name} does not cover the window.`);
  const sides = [inner.x, size.width - inner.x - inner.width, inner.y, size.height - inner.y - inner.height];
  assert.ok(Math.min(...sides) >= 23, `${name} fills the window.`);
  assert.ok(Math.abs((sides[0] ?? 0) - (sides[1] ?? 0)) <= 1, `${name} is not in the centre of the window.`);
  assert.ok(Math.abs((sides[2] ?? 0) - (sides[3] ?? 0)) <= 1, `${name} is not in the centre of the window.`);
}

async function tabStaysInCard(name: string): Promise<void> {
  for (const key of ["Shift+Tab", "Shift+Tab", "Tab", "Tab", "Tab", "Tab"]) {
    await page.keyboard.press(key);
    const inside = await card.evaluate(
      (node) => node.contains(document.activeElement) || document.activeElement === document.body,
    );
    assert.ok(inside, `${key} moves the focus out of ${name}.`);
  }
}

const closers: readonly { name: string; close: () => Promise<void> }[] = [
  { name: "Escape", close: () => page.keyboard.press("Escape") },
  { name: "a click outside", close: clickVeil },
  {
    name: "the close button",
    close: () =>
      card
        .getByRole("button", { name: t("common.close"), exact: true })
        .first()
        .click(),
  },
];

async function holdsFocus(target: Locator): Promise<void> {
  const element = await target.elementHandle();
  await page.waitForFunction((node) => node?.contains(document.activeElement) === true, element);
}

function chatRow(name: string): Locator {
  return chatList.getByRole("button", { name: new RegExp(`^${RegExp.escape(name)},`, "u") });
}

const results: string[] = [];
let composer: Locator | undefined;
let passed = false;
mkdirSync(OUT, { recursive: true });
try {
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en", "Set the app language to English.");
  const [agent] = await page.evaluate(() => window.daniDex.agent.listAgents());
  assert.ok(agent, "This test needs one agent.");
  await chatRow(agent.name).click();
  const field = page.getByRole("textbox", { name: `Message ${agent.name}`, exact: true, includeHidden: true });
  await field.waitFor();
  assert.equal((await field.innerText()).trim(), "", "Clear the message box of the first agent first.");
  await field.fill(DRAFT);
  composer = field;

  for (const { name, title, trigger, open, heading } of pages) {
    assert.ok(await trigger.isVisible(), `Pin the ${name} page first.`);
    for (const { name: closer, close } of closers) {
      await open();
      await heading.waitFor();
      await dialog(title).waitFor();
      assert.equal(await card.getAttribute("aria-modal"), "true");
      await holdsFocus(card);
      assert.equal(await field.isVisible(), true, `${name} hides the chat.`);
      assert.equal(await chatRow(agent.name).isVisible(), true, `${name} hides the chat list.`);
      await cardIsCentred(name);
      if (closer === "a click outside") await tabStaysInCard(name);
      if (closer === "Escape") await page.screenshot({ path: resolve(OUT, `${name}.png`) });
      await close();
      await card.waitFor({ state: "detached" });
      await holdsFocus(trigger);
      assert.equal((await field.innerText()).trim(), DRAFT);
      results.push(`${closer} closes ${name}, gives the focus back and keeps the typed text.`);
    }
  }

  const [settings, usage, marketplace] = pages;
  await settings.open();
  const search = page.getByRole("searchbox", { name: t("app.settingsPage.search") });
  await search.fill("theme");
  await page.keyboard.press("Escape");
  assert.equal(await search.inputValue(), "");
  assert.equal(await card.isVisible(), true);
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "detached" });
  results.push("Escape clears the search text first and closes settings after that.");

  await usage.open();
  await usage.heading.waitFor();
  assert.equal(
    await card.getByRole("tab", { name: t("usage.panel.title"), exact: true }).getAttribute("aria-current"),
    "page",
    "Usage does not open as an entry of the settings.",
  );
  const pane = card.locator(".settings-modal-content");
  const groupsTop = await card.locator(".settings-page-groups").evaluate((groups) => groups.scrollTop);
  await pane.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  assert.equal(await card.locator(".settings-page-groups").evaluate((groups) => groups.scrollTop), groupsTop);
  assert.equal(
    await pane.evaluate(
      (element) =>
        [...element.querySelectorAll("*")].filter(
          (child) =>
            ["auto", "scroll"].includes(getComputedStyle(child).overflowY) &&
            child.scrollHeight > child.clientHeight + 1,
        ).length,
    ),
    0,
    "The Usage entry has a second scroll area.",
  );
  results.push("Usage opens as an entry of the settings with one scroll area.");
  const period = card.getByRole("button", { name: t("usage.panel.period") });
  await period.click();
  const list = page.getByRole("listbox");
  await list.waitFor();
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  assert.equal(await card.isVisible(), true);
  await holdsFocus(card);
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "detached" });
  results.push("Escape closes an open list first and closes usage after that.");

  await usage.open();
  await period.click();
  await list.waitFor();
  await clickVeil();
  await list.waitFor({ state: "detached" });
  assert.equal(await card.isVisible(), true, "A click outside closes the list and the card together.");
  await holdsFocus(card);
  await clickVeil();
  await card.waitFor({ state: "detached" });
  results.push("A click outside closes an open list first and closes usage after that.");

  await page.setViewportSize({ width: 1600, height: 900 });
  for (const behind of [usage.trigger, chatRow(agent.name)]) {
    await settings.open();
    await settings.heading.waitFor();
    await clickBehind(behind);
    await card.waitFor({ state: "detached" });
    assert.equal(await usage.heading.count(), 0, "A click on the veil also presses the button below it.");
  }
  assert.equal((await field.innerText()).trim(), DRAFT);
  results.push("A click on the rail or on a chat below the veil closes the card and does nothing else.");

  await settings.open();
  await settings.heading.waitFor();
  const groups = card.getByRole("tablist", { name: t("settings.sections.label"), exact: true });
  const general = groups.getByRole("tab", { name: t("settings.tab.general.title"), exact: true });
  const looks = groups.getByRole("tab", { name: t("settings.appearance.title"), exact: true });
  await looks.waitFor();
  assert.equal(await card.locator(".settings-page-groups").count(), 1);
  await looks.click();
  await card.locator('.settings-modal-tab-panel[data-tab="appearance"]').waitFor();
  assert.equal(await looks.getAttribute("aria-current"), "page");
  await general.click();
  await card.locator('.settings-modal-tab-panel[data-tab="general"]').waitFor();
  assert.equal(await looks.isVisible(), true, "The list of groups goes away when a group opens.");
  await card.getByRole("button", { name: t("settings.home.backTo"), exact: true }).click();
  await card.getByRole("list", { name: t("settings.home.tasks") }).waitFor();
  await card
    .getByRole("toolbar", { name: t("server.settings.sections"), exact: true })
    .getByRole("button", { name: t("server.settings.membersTitle"), exact: true })
    .click();
  const members = card
    .getByRole("tablist", { name: t("server.settings.sections"), exact: true })
    .getByRole("tab", { name: t("server.settings.membersTitle"), exact: true });
  await members.waitFor();
  await holdsFocus(members);
  assert.equal(await members.getAttribute("aria-current"), "page");
  await card
    .getByRole("toolbar", { name: t("settings.sections.label"), exact: true })
    .getByRole("button", { name: t("settings.appearance.title"), exact: true })
    .click();
  await holdsFocus(looks);
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "detached" });
  results.push("Escape closes settings with the focus in the list of groups.");
  results.push("Settings shows one list with your groups and the server groups, and each group opens beside it.");

  await page.setViewportSize({ width: 960, height: 640 });
  await settings.open();
  await settings.heading.waitFor();
  await cardIsCentred("settings in the smallest window");
  assert.equal(await looks.isVisible(), true, "The smallest window hides the list of groups.");
  await page.screenshot({ path: resolve(OUT, "settings-smallest.png") });
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "detached" });
  results.push("The smallest window shows the list of groups in the centred card.");

  await page.setViewportSize({ width: 740, height: 640 });
  await marketplace.open();
  await marketplace.heading.waitFor();
  const title = card.getByRole("heading", { level: 2, name: t("marketplace.title"), exact: true });
  const kinds = card.getByRole("navigation", { name: t("marketplace.kinds"), exact: true });
  const [cardBox, titleBox, kindsBox] = [
    await card.boundingBox(),
    await title.boundingBox(),
    await kinds.boundingBox(),
  ];
  assert.ok(cardBox && titleBox && kindsBox);
  assert.ok(cardBox.width <= 720);
  assert.ok(titleBox.width > 40 && titleBox.height > 10, "The narrow card hides the marketplace title.");
  assert.ok(titleBox.y >= cardBox.y && titleBox.y + titleBox.height <= kindsBox.y, "The title is not in the top row.");
  await page.screenshot({ path: resolve(OUT, "marketplace-narrow.png") });
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "detached" });
  results.push("A narrow card, as with a large interface size, shows the marketplace title above the kinds.");
  passed = true;
} finally {
  await composer?.fill("").catch((error) => logger.warn("the message box was not cleared", error));
  writeFileSync(resolve(OUT, "report.json"), `${JSON.stringify({ passed, results }, null, 2)}\n`);
  await session.close();
}
logger.info(`${results.length} checks passed`);
