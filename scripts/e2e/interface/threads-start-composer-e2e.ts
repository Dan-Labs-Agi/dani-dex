import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { writeFakeCodex } from "../../dev-automation/bench-fake-codex";
import { connectChannelE2e, waitFor } from "../messaging/channel-e2e-support";

const NAME = "threads-start-composer-e2e";
const FIRST_AGENT = "Start composer one";
const SECOND_AGENT = "Start composer two";
const FIRST_MODEL = "gpt-5.5";
const SECOND_MODEL = "gpt-6-mini";
const SECOND_SERVER = "Start composer server";
const KEPT_FILE = "kept-draft.txt";
const english = translateFor("en");
const logger = createDaniDexLogger(NAME);
const out = resolve(".dani-build", NAME);
const codexDirectory = resolve(out, "fake-codex");
const codexLog = resolve(codexDirectory, "codex.jsonl");
const earlierLog = existsSync(codexLog) ? readFileSync(codexLog, "utf8").length : 0;

if (process.argv.includes("--prepare")) {
  const codex = await writeFakeCodex(codexDirectory, { deltaMs: 20, deltas: 40, secondModel: SECOND_MODEL });
  const assignments = Object.entries(codex.environment)
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(" ");
  logger.info(
    [
      "Stop the dev stack of this worktree (bun run dev:stop), then start it with the fake Codex:",
      `  env ${assignments} bun run dev`,
      "Then run:",
      "  bun run test:threads-start-composer --allow-mutations",
    ].join("\n"),
  );
} else await run();

function turnModels(text: string): unknown[] {
  return readFileSync(codexLog, "utf8")
    .slice(earlierLog)
    .split("\n")
    .filter(Boolean)
    .map((line): unknown => JSON.parse(line))
    .filter(isDynamicRecord)
    .filter((entry) => typeof entry.input === "string" && entry.input.includes(text))
    .map((entry) => entry.model);
}

async function run(): Promise<void> {
  const session = await connectChannelE2e(NAME);
  const results: string[] = [];
  let passed = false;
  const page = session.page;
  page.setDefaultTimeout(15_000);
  const created: string[] = [];
  let secondServerId: string | undefined;

  const composer = page.locator(".tasks-page-composer");
  const box = composer.getByRole("textbox", { name: english("conversation.tasks.page.ask"), exact: true });
  const picker = composer.locator(".provider-model-trigger");
  const mode = composer.locator(".composer-mode");
  const connectApps = composer.getByRole("button", { name: new RegExp(`^${english("composer.connectApps")}`, "u") });
  const undo = page.getByRole("button", { name: english("conversation.tasks.page.undo"), exact: true });
  const chatPicker = page.locator(".conversation-panel .provider-model-trigger").filter({ visible: true });

  const profiles = () => page.evaluate(() => window.daniDex.agent.listAgents());
  const savedModel = async (agentId: string) => (await profiles()).find((agent) => agent.id === agentId)?.model;
  const autoApproves = async (agentId: string) =>
    (await page.evaluate((id) => window.daniDex.agent.getAgentAdminSettings(id), agentId)).autoApprove;

  const modelSaved = (agentId: string, expected: string) =>
    waitFor(
      page,
      `the saved model ${expected}`,
      () => savedModel(agentId),
      (model) => model === expected,
    );

  async function createAgent(name: string): Promise<string> {
    const agent = await page.evaluate((input) => window.daniDex.agent.createAgent(input), {
      name,
      description: "Checks the message box of the Threads page.",
      avatarSeed: NAME,
      avatarHue: null,
      initialMessage: "Greet the user in one sentence.",
      provider: "codex",
      model: FIRST_MODEL,
      reasoningEffort: "low",
    } as const);
    created.push(agent.id);
    await page.evaluate((agentId) => {
      return window.daniDex.agent.updateAgentAdminSettings({ agentId, access: "full", autoApprove: true });
    }, agent.id);
    return agent.id;
  }

  async function openThreads(): Promise<void> {
    await page
      .getByRole("button", { name: new RegExp(`^${english("app.rail.tasks")}`, "u") })
      .filter({ visible: true })
      .first()
      .click();
    await box.waitFor();
  }

  async function pickAgent(name: string): Promise<void> {
    await composer.locator(".tasks-page-agent").click();
    await page.getByRole("option", { name: new RegExp(`^${name}`, "u") }).click();
    await composer
      .getByRole("button", { name: english("conversation.tasks.page.agent", { name }), exact: true })
      .waitFor();
  }

  async function pickModel(model: string): Promise<void> {
    await picker.click();
    await page.getByRole("option", { name: new RegExp(`^${model}(?:,|$)`, "iu") }).click();
    await picker.filter({ hasText: model }).waitFor();
  }

  const boxText = async () => (await box.innerText()).trim();
  const boxShows = (expected: string) =>
    waitFor(page, `the text ${JSON.stringify(expected)} in the box`, boxText, (text) => text === expected);

  async function switchServer(name: string): Promise<void> {
    await page.getByRole("button", { name: new RegExp(`^${english("server.menu.open", { name: "" })}`, "u") }).click();
    await page.getByRole("menuitem", { name, exact: true }).click();
    await page.getByRole("button", { name: english("server.menu.open", { name }), exact: true }).waitFor();
  }

  async function openAgentChat(name: string): Promise<void> {
    await page
      .getByRole("navigation", { name: english("sidebar.nav.label"), exact: true })
      .getByRole("button", { name: new RegExp(`^${name}(?:,|\\.|$)`, "u") })
      .click();
  }

  try {
    await waitFor(
      page,
      "both models of the fake Codex",
      () => page.evaluate(() => window.daniDex.agent.listModels()),
      (models) => [FIRST_MODEL, SECOND_MODEL].every((id) => models.some((model) => model.id === id)),
    );
    const firstId = await createAgent(FIRST_AGENT);
    const secondId = await createAgent(SECOND_AGENT);

    await openThreads();
    await pickAgent(SECOND_AGENT);
    await pickModel(SECOND_MODEL);
    await modelSaved(secondId, SECOND_MODEL);
    assert.equal(await savedModel(firstId), FIRST_MODEL);
    await mode.click();
    await page.getByRole("menuitemradio", { name: new RegExp(`^${english("composer.mode.ask")}`, "u") }).click();
    await waitFor(
      page,
      "the saved mode",
      () => autoApproves(secondId),
      (approves) => !approves,
    );
    assert.equal(await autoApproves(firstId), true);
    results.push("The mode and the model of the Threads page change the picked agent only.");

    await pickAgent(FIRST_AGENT);
    await picker.filter({ hasText: FIRST_MODEL }).waitFor();
    await mode.filter({ hasText: english("agentSettings.access.full") }).waitFor();
    results.push("The agent switcher shows the mode and the model of the picked agent.");

    const words = "Keep these words.";
    await box.fill(words);
    await connectApps.click();
    const marketplace = page.getByRole("dialog", { name: english("app.rail.marketplace"), exact: true });
    await marketplace.waitFor();
    await marketplace
      .getByRole("button", { name: english("common.close"), exact: true })
      .first()
      .click();
    await box.waitFor();
    assert.equal((await box.textContent())?.trim(), words);
    await connectApps.click();
    await marketplace
      .getByRole("heading", { name: english("marketplace.title"), exact: true })
      .first()
      .waitFor();
    await page.keyboard.press("Escape");
    await marketplace.waitFor({ state: "detached" });
    await box.hover();
    assert.equal((await box.textContent())?.trim(), words);
    results.push("The close button and Escape of the Marketplace go back to the Threads page and its text.");

    const request = "Name the model of this thread.";
    await box.fill(request);
    await pickModel(SECOND_MODEL);
    await box.press("Enter");
    await page.getByRole("button", { name: new RegExp(`^${request}`, "u") }).click();
    await waitFor(
      page,
      "the turn of the new thread",
      async () => turnModels(request),
      (models) => models.length > 0,
    );
    assert.deepEqual(turnModels(request), [SECOND_MODEL]);
    results.push("A thread that starts directly after a model change runs with the new model.");

    await openThreads();
    const waiting = "Name the model that the box showed.";
    await box.fill(waiting);
    await box.press("Enter");
    await undo.waitFor();
    await picker.click();
    const otherModel = page.getByRole("option", { name: new RegExp(`^${FIRST_MODEL}(?:,|$)`, "iu") });
    await otherModel.waitFor();
    assert.ok(await undo.isVisible(), "The undo time ended before the model change.");
    await otherModel.click();
    await undo.waitFor({ state: "detached" });
    await modelSaved(firstId, FIRST_MODEL);
    await waitFor(
      page,
      "the turn of the thread that waited",
      async () => turnModels(waiting),
      (models) => models.length > 0,
    );
    assert.deepEqual(turnModels(waiting), [SECOND_MODEL]);
    results.push(
      "A model change in the undo time starts the waiting thread first, with the model that the box showed.",
    );

    await openThreads();
    const firstServer = (await page.evaluate(() => window.daniDex.servers.list())).find((server) => server.active);
    assert.ok(firstServer);
    secondServerId = (await page.evaluate((name) => window.daniDex.localServers.create(name), SECOND_SERVER)).id;
    const draft = "Keep this text on the first server.";
    await box.fill(draft);
    await composer
      .locator('input[type="file"]')
      .setInputFiles({ name: KEPT_FILE, mimeType: "text/plain", buffer: Buffer.from("A kept file.") });
    const withFile = await waitFor(page, "the file in the box", boxText, (text) => text.includes(KEPT_FILE));
    await switchServer(SECOND_SERVER);
    await boxShows("");
    const otherDraft = "Keep this text on the second server.";
    await box.fill(otherDraft);
    await switchServer(firstServer.name);
    await boxShows(withFile);
    await switchServer(SECOND_SERVER);
    await boxShows(otherDraft);
    await switchServer(firstServer.name);
    await boxShows(withFile);
    await box.press("Enter");
    await page.getByRole("button", { name: new RegExp(`^${draft}`, "u") }).click();
    await waitFor(
      page,
      "the turn of the thread with the kept file",
      async () => turnModels(draft),
      (models) => models.length > 0,
    );
    results.push("Each server keeps its own unsent text and file, and a thread starts with the kept file.");

    await openThreads();
    await openAgentChat(SECOND_AGENT);
    await chatPicker.filter({ hasText: SECOND_MODEL }).waitFor();
    await modelSaved(firstId, FIRST_MODEL);
    await chatPicker.filter({ hasText: SECOND_MODEL }).waitFor();
    results.push("A model change on the Threads page does not show in the chat of another agent.");

    passed = true;
  } finally {
    writeFileSync(resolve(out, "report.json"), `${JSON.stringify({ results, passed }, null, 2)}\n`);
    try {
      for (const agentId of created)
        await waitFor(
          page,
          "the end of the turns of the test agents",
          () =>
            page.evaluate(
              (id) =>
                window.daniDex.agent.deleteAgent(id).then(
                  () => true,
                  () => false,
                ),
              agentId,
            ),
          (deleted) => deleted,
        );
      if (secondServerId) await page.evaluate((id) => window.daniDex.localServers.delete(id), secondServerId);
    } finally {
      await session.close();
    }
  }
  process.stdout.write(`${JSON.stringify({ results, passed }, null, 2)}\n`);
}
