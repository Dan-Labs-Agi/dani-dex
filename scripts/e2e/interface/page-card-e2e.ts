import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import type { Locator } from "playwright-core";
import { assertMutationAllowed, connectToDevApp } from "../../dev-automation/cdp-client";
import { readDevInstanceRecords } from "../../dev-automation/instance-registry";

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
const veil = page.locator(".window-page-veil");
const chatList = page.getByRole("navigation", { name: t("sidebar.nav.label"), exact: true });
const rail = page.getByRole("navigation", { name: t("app.rail.label"), exact: true });
const pages = [
  {
    name: "settings",
    button: new RegExp(`^${t("app.rail.settings")}(?:\\.|$)`, "u"),
    heading: page.getByRole("heading", { level: 1, name: t("app.settingsPage.title"), exact: true }),
  },
  {
    name: "usage",
    button: /^Usage$|Open usage$/u,
    heading: page.getByRole("region", { name: t("usage.panel.label"), exact: true }),
  },
  {
    name: "marketplace",
    button: new RegExp(`^${t("app.rail.marketplace")}$`, "u"),
    heading: page.getByRole("region", { name: t("marketplace.title"), exact: true }),
  },
] as const;

async function clickVeil(): Promise<void> {
  const box = await veil.boundingBox();
  assert.ok(box);
  await veil.click({ position: { x: box.width / 2, y: box.height - 3 } });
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

  for (const { name, button, heading } of pages) {
    const trigger = rail.getByRole("button", { name: button }).first();
    assert.ok(await trigger.isVisible(), `Pin ${name} to the rail first.`);
    for (const { name: closer, close } of closers) {
      await trigger.click();
      await heading.waitFor();
      await holdsFocus(card);
      assert.equal(await field.isVisible(), true, `${name} hides the chat.`);
      assert.equal(await chatRow(agent.name).isVisible(), true, `${name} hides the chat list.`);
      const [inner, outer] = [await card.boundingBox(), await veil.boundingBox()];
      assert.ok(inner && outer);
      assert.ok(inner.x > outer.x && inner.x + inner.width < outer.x + outer.width, `${name} fills the chat.`);
      assert.ok(inner.y > outer.y && inner.y + inner.height < outer.y + outer.height, `${name} fills the chat.`);
      if (closer === "Escape") await page.screenshot({ path: resolve(OUT, `${name}.png`) });
      await close();
      await card.waitFor({ state: "detached" });
      await holdsFocus(trigger);
      assert.equal((await field.innerText()).trim(), DRAFT);
      results.push(`${closer} closes ${name}, gives the focus back and keeps the typed text.`);
    }
  }

  const [settings, usage, marketplace] = pages;
  await rail.getByRole("button", { name: settings.button }).first().click();
  const search = page.getByRole("searchbox", { name: t("app.settingsPage.search") });
  await search.fill("theme");
  await page.keyboard.press("Escape");
  assert.equal(await search.inputValue(), "");
  assert.equal(await card.isVisible(), true);
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "detached" });
  results.push("Escape clears the search text first and closes settings after that.");

  await rail.getByRole("button", { name: usage.button }).first().click();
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

  await rail.getByRole("button", { name: usage.button }).first().click();
  await period.click();
  await list.waitFor();
  await clickVeil();
  await list.waitFor({ state: "detached" });
  assert.equal(await card.isVisible(), true, "A click outside closes the list and the card together.");
  await holdsFocus(card);
  await clickVeil();
  await card.waitFor({ state: "detached" });
  results.push("A click outside closes an open list first and closes usage after that.");

  await rail.getByRole("button", { name: settings.button }).first().click();
  await settings.heading.waitFor();
  await rail.getByRole("button", { name: usage.button }).first().click();
  await usage.heading.waitFor();
  assert.equal(await settings.heading.count(), 0);
  await chatRow(agent.name).click();
  await card.waitFor({ state: "detached" });
  assert.equal((await field.innerText()).trim(), DRAFT);
  results.push("The rail changes the page in the card, and a click on a chat closes the card.");

  await page.setViewportSize({ width: 960, height: 640 });
  await rail.getByRole("button", { name: marketplace.button }).first().click();
  await marketplace.heading.waitFor();
  const title = card.getByRole("heading", { level: 2, name: t("marketplace.title"), exact: true });
  const kinds = card.getByRole("navigation", { name: t("marketplace.kinds"), exact: true });
  const [cardBox, titleBox, kindsBox] = [
    await card.boundingBox(),
    await title.boundingBox(),
    await kinds.boundingBox(),
  ];
  assert.ok(cardBox && titleBox && kindsBox);
  assert.ok(cardBox.width <= 720, "The card is not narrow at the smallest window.");
  assert.ok(titleBox.width > 40 && titleBox.height > 10, "The narrow card hides the marketplace title.");
  assert.ok(titleBox.y >= cardBox.y && titleBox.y + titleBox.height <= kindsBox.y, "The title is not in the top row.");
  await page.screenshot({ path: resolve(OUT, "marketplace-narrow.png") });
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "detached" });
  results.push("The smallest window shows the marketplace title above the kinds.");
  passed = true;
} finally {
  await composer?.fill("").catch((error) => logger.warn("the message box was not cleared", error));
  writeFileSync(resolve(OUT, "report.json"), `${JSON.stringify({ passed, results }, null, 2)}\n`);
  await session.close();
}
logger.info(`${results.length} checks passed`);
