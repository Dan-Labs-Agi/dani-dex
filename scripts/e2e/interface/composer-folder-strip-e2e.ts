import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { AGENT_WELCOME_ITEM_TYPE } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { writeFakeCodex } from "../../dev-automation/bench-fake-codex";
import { connectChannelE2e, waitFor } from "../messaging/channel-e2e-support";

const NAME = "composer-folder-strip-e2e";
const AGENT_NAME = "Folder strip check";
const CODEX_MODEL = "gpt-5.5";
const english = translateFor("en");
const logger = createDaniDexLogger(NAME);
const out = resolve(".dani-build", NAME);

if (process.argv.includes("--prepare")) {
  const codex = await writeFakeCodex(resolve(out, "fake-codex"), { deltaMs: 20, deltas: 40 });
  const assignments = Object.entries(codex.environment)
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(" ");
  logger.info(
    [
      "Stop the dev stack of this worktree (bun run dev:stop), then start it with the fake Codex:",
      `  env ${assignments} bun run dev`,
      "Then run:",
      "  bun run test:composer-folder-strip --allow-mutations",
    ].join("\n"),
  );
} else await run();

async function run(): Promise<void> {
  const session = await connectChannelE2e(NAME);
  const website = resolve(out, "folders/Website");
  const invoices = resolve(out, "folders/Invoices");
  mkdirSync(website, { recursive: true });
  mkdirSync(invoices, { recursive: true });
  const results: string[] = [];
  let passed = false;
  const page = session.page;
  page.setDefaultTimeout(15_000);

  const strip = page.locator(".composer-strip").filter({ visible: true });
  const menu = page.getByRole("menu", { name: /^Work in a folder/u });
  const trigger = strip.getByRole("button", { name: /^Work in a folder/u });
  const row = (name: string) => menu.getByRole("menuitemcheckbox", { name, exact: true });

  async function openMenu(): Promise<void> {
    await menu.waitFor({ state: "detached" });
    await trigger.click();
    await menu.waitFor();
  }

  async function agents() {
    return page.evaluate(() => window.daniDex.agent.listAgents());
  }

  async function folders(agentId: string): Promise<string[]> {
    const list = await page.evaluate((id) => window.daniDex.agent.listAgentFolders(id), agentId);
    return list.folders.map((folder) => folder.path);
  }

  async function change(kind: "addAgentFolder" | "removeAgentFolder", agentId: string, path: string): Promise<void> {
    await page.evaluate(([name, input]) => window.daniDex.agent[name](input), [kind, { agentId, path }] as const);
  }

  async function buttonShows(text: string): Promise<void> {
    await strip.getByRole("button").getByText(text, { exact: true }).waitFor();
  }

  async function setAccess(
    settings: { access: "workspace" } | { access: "full"; autoApprove: boolean },
  ): Promise<void> {
    await page.evaluate((input) => window.daniDex.agent.updateAgentAdminSettings(input), { agentId, ...settings });
  }

  const wideAccess = (label: string) =>
    menu.getByText(
      english("agentSettings.folders.wideAccess", {
        access: label,
        agent: AGENT_NAME,
        workspace: english("agentSettings.access.workspace"),
      }),
      { exact: true },
    );

  async function turnDone(answers: number): Promise<void> {
    await waitFor(
      page,
      `${answers} answers and no running turn`,
      () => page.evaluate((id) => window.daniDex.agent.readConversation(id), agentId),
      ({ activeTurnId, messages }) =>
        activeTurnId === null &&
        messages.filter((message) => message.author === "assistant" && message.status === "completed").length >=
          answers,
    );
  }

  async function send(text: string, box = message): Promise<void> {
    await box.fill(text);
    await box.press("Enter");
    await strip.waitFor({ state: "detached" });
  }

  async function threadsDone(count: number): Promise<void> {
    await waitFor(
      page,
      `${count} finished threads`,
      () => page.evaluate((id) => window.daniDex.agent.listTasks(id), agentId),
      ({ tasks }) => tasks.filter((task) => task.state === "idle" && task.outcome === "completed").length === count,
    );
  }

  let agentId = "";
  let otherId = "";
  const message = page.getByRole("textbox", { name: `Message ${AGENT_NAME}`, exact: true });
  const newThreadMessage = page.getByRole("textbox", {
    name: english("conversation.threads.view.newPlaceholder", { name: AGENT_NAME }),
    exact: true,
  });
  const chatList = page.getByRole("navigation", { name: "Chat list", exact: true });
  const agentRow = chatList.getByRole("button", { name: new RegExp(`^${AGENT_NAME}(?:,|\\.|$)`, "u") });

  try {
    const other = (await agents()).find((agent) => (agent.additionalFolders ?? []).length === 0);
    assert.ok(other, "This test needs one agent without folders.");
    otherId = other.id;
    await waitFor(
      page,
      `the ${CODEX_MODEL} model of the fake Codex`,
      () => page.evaluate(() => window.daniDex.agent.listModels()),
      (models) => models.some((model) => model.provider === "codex" && model.id === CODEX_MODEL),
    );
    const created = await page.evaluate((input) => window.daniDex.agent.createAgent(input), {
      name: AGENT_NAME,
      description: "Checks the row under the message box.",
      avatarSeed: NAME,
      avatarHue: null,
      initialMessage: "Greet the user in one sentence.",
      provider: "codex",
      model: CODEX_MODEL,
      reasoningEffort: "low",
    } as const);
    agentId = created.id;
    await agentRow.click();
    await message.waitFor();
    await turnDone(1);
    const greeting = await page.evaluate((id) => window.daniDex.agent.readConversation(id), agentId);
    assert.ok(greeting.messages.every((row) => row.author !== "user" || row.itemType === AGENT_WELCOME_ITEM_TYPE));
    await trigger.waitFor();
    results.push("The row shows in a chat that holds only a greeting without a question.");

    await buttonShows("Work in a folder");
    await buttonShows("Connect apps");
    const offered = await page.evaluate(async () => {
      const { skills } = window.daniDex;
      const connected = await skills.composioConnected();
      const apps = await skills.composioApps().catch(() => []);
      return connected.length > 0 ? [] : apps.slice(0, 3).map((app) => app.name);
    });
    if (offered.length > 0) {
      const names = offered.join(english("format.list.separator"));
      const name = english("composer.connectApps.suggested", { names });
      await strip.getByRole("button", { name, exact: true }).waitFor();
      results.push("With no connected app, the Connect apps button names the first apps of the Composio list.");
    } else
      results.push("Not checked: the names on the Connect apps button. An app is connected, or there is no app list.");
    await openMenu();
    assert.equal(await row("No folder").getAttribute("aria-checked"), "true");
    assert.equal(await menu.getByRole("menuitem").last().textContent(), "New folder…");
    const menuBox = await menu.boundingBox();
    const buttonBox = await trigger.boundingBox();
    assert.ok(menuBox && buttonBox && menuBox.y + menuBox.height <= buttonBox.y);
    await wideAccess(english("agentSettings.access.ask")).waitFor();
    await setAccess({ access: "full", autoApprove: true });
    await wideAccess(english("agentSettings.access.full")).waitFor();
    await page.screenshot({ path: resolve(out, "no-folder.png") });
    await setAccess({ access: "workspace" });
    await wideAccess(english("agentSettings.access.full")).waitFor({ state: "detached" });
    results.push("The menu says that the agent can change all files, and says it only while that is true.");
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    await strip.locator(":focus").and(trigger).waitFor();
    results.push("The menu opens upward, marks No folder, and gives the focus back after Escape.");

    await change("addAgentFolder", otherId, website);
    await openMenu();
    assert.equal(await row("Website").getAttribute("aria-checked"), "false");
    await row("Website").focus();
    await change("addAgentFolder", otherId, invoices);
    await row("Invoices").waitFor();
    assert.equal(await row("Website").evaluate((element) => element === document.activeElement), true);
    results.push("A row keeps the focus when the folder list changes while the menu is open.");
    await row("Website").click();
    await buttonShows("Website");
    assert.deepEqual(await folders(agentId), [website]);
    results.push("A folder of another agent is in the menu. A click adds it, and the button shows its name.");

    await openMenu();
    await row("Invoices").click();
    await buttonShows("2 folders");
    await openMenu();
    await page.screenshot({ path: resolve(out, "two-folders.png") });
    await row("Invoices").click();
    await buttonShows("Website");
    assert.deepEqual(await folders(agentId), [website]);
    results.push("The button shows the count. A click on a marked folder takes only that folder away.");

    await change("addAgentFolder", agentId, invoices);
    await buttonShows("2 folders");
    await openMenu();
    await row("No folder").click();
    const question = page.getByRole("alertdialog", { name: `Remove 2 folders from ${AGENT_NAME}?`, exact: true });
    await question.getByRole("button", { name: "Cancel", exact: true }).click();
    await question.waitFor({ state: "hidden" });
    assert.deepEqual((await folders(agentId)).map((path) => basename(path)).sort(), ["Invoices", "Website"]);
    await openMenu();
    await row("No folder").click();
    await question.getByRole("button", { name: "Remove", exact: true }).click();
    await buttonShows("Work in a folder");
    assert.deepEqual(await folders(agentId), []);
    await page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Website and Invoices" })
      .getByRole("button", { name: "Undo", exact: true })
      .click();
    await buttonShows("2 folders");
    assert.deepEqual(await folders(agentId), [website, invoices]);
    results.push("No folder asks first, Cancel keeps the folders, Remove takes them away, and Undo brings them back.");

    const request = "Read the notes.";
    await send(request);
    await turnDone(2);
    assert.equal(await strip.count(), 0);
    results.push("The row goes when the person sends a message, and stays away after the answer.");
    await page.evaluate((id) => window.daniDex.agent.clearContext(id), agentId);
    await trigger.waitFor();
    await page.getByText(request, { exact: true }).first().waitFor();
    await page.screenshot({ path: resolve(out, "after-new-chat.png") });
    results.push("The row shows again after New chat, with the earlier messages above the marker.");
    await send("Read the notes again.");
    await turnDone(3);
    assert.equal(await strip.count(), 0);
    results.push("The row goes again with the first message after New chat.");

    await agentRow.click({ button: "right" });
    await page.getByRole("menuitem", { name: english("sidebar.agentMenu.newThread"), exact: true }).click();
    await newThreadMessage.waitFor();
    await buttonShows("2 folders");
    await buttonShows("Connect apps");
    await page.screenshot({ path: resolve(out, "new-thread.png") });
    results.push("The row shows in a new thread of an agent that has messages in its chat.");
    await openMenu();
    await menu.getByText(english("composer.folders.scope", { agent: AGENT_NAME }), { exact: true }).waitFor();
    await row("Invoices").click();
    await buttonShows("Website");
    assert.deepEqual(await folders(agentId), [website]);
    results.push("The menu of a new thread changes the folders of the agent, and says so.");
    await send("Read the notes in a thread.", newThreadMessage);
    await threadsDone(1);
    assert.equal(await strip.count(), 0);
    results.push("The row goes with the first message of the thread, and stays away after the answer.");
    await chatList
      .getByRole("list", { name: english("sidebar.threads.label", { name: AGENT_NAME }), exact: true })
      .getByRole("button", { name: new RegExp(`^${english("sidebar.agentMenu.newThread")}`, "u") })
      .click();
    await newThreadMessage.waitFor();
    await buttonShows("Website");
    results.push("The row shows after New thread under the agent in the sidebar.");

    passed = true;
  } finally {
    writeFileSync(resolve(out, "report.json"), `${JSON.stringify({ results, passed }, null, 2)}\n`);
    try {
      if (agentId) await page.evaluate((id) => window.daniDex.agent.deleteAgent(id), agentId);
      if (otherId)
        for (const path of await folders(otherId))
          if (path === website || path === invoices) await change("removeAgentFolder", otherId, path);
    } finally {
      rmSync(resolve(out, "folders"), { recursive: true, force: true });
      await session.close();
    }
  }
  process.stdout.write(`${JSON.stringify({ results, passed }, null, 2)}\n`);
}
