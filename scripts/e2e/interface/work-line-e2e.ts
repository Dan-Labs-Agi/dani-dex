import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { agentPermissionLevel, agentPermissionUpdate } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { writeFakeCodex } from "../../dev-automation/bench-fake-codex";
import { argument, connectChannelE2e, WAIT_MS, waitFor, writeReport } from "../messaging/channel-e2e-support";

const NAME = "work-line-e2e";
const FAKE_CODEX_DIRECTORY = join(resolve(import.meta.dirname, "../../../.dani-build", NAME), "fake-codex");
const CODEX_MODEL = "gpt-5.5";
const COMMANDS = 5;
const LINE = '[data-chat-search-message^="thinking:"]';
const logger = createDaniDexLogger(NAME);
const english = translateFor("en");
const agentId = argument("agent") ?? "chief";

if (process.argv.includes("--prepare")) {
  const codex = await writeFakeCodex(FAKE_CODEX_DIRECTORY, {
    deltaMs: 60,
    deltas: 60,
    reasoning: true,
    commands: true,
    approval: true,
  });
  const assignments = Object.entries(codex.environment)
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(" ");
  logger.info(
    [
      "Stop the dev stack of this worktree (bun run dev:stop), then start it with the fake Codex:",
      `  env ${assignments} bun run dev`,
      "Then run:",
      `  bun scripts/e2e/interface/${NAME}.ts --allow-mutations`,
    ].join("\n"),
  );
} else await run();

async function run(): Promise<void> {
  const session = await connectChannelE2e(NAME);
  const { page } = session;
  const checks: string[] = [];
  const passed = (check: string) => {
    checks.push(check);
    logger.info(check);
  };
  try {
    await waitFor(
      page,
      `the ${CODEX_MODEL} model of the fake Codex`,
      () => page.evaluate(() => window.daniDex.agent.listModels()),
      (models) => models.some((model) => model.provider === "codex" && model.id === CODEX_MODEL),
    );
    await page.evaluate(
      ({ id, model }) =>
        window.daniDex.agent.updateAgent({ agentId: id, provider: "codex", model, reasoningEffort: "low" }),
      { id: agentId, model: CODEX_MODEL },
    );
    await page.locator(`[data-chat-id="${agentId}"] button`).first().click();
    const lines = page.locator(LINE);
    const line = lines.last();
    const status = line.getByRole("status").first();
    const results = page.locator(".approval-result");
    const permissionLevel = () =>
      page.evaluate(
        (id) =>
          window.daniDex.agent.getAgentAdminSettings(id).then(({ access, autoApprove }) => ({ access, autoApprove })),
        agentId,
      );
    const send = (text: string) =>
      page.evaluate((input) => window.daniDex.agent.sendMessage(input).then(() => null), { agentId, text });
    const statusHas = (text: string) =>
      waitFor(
        page,
        `the line says "${text}"`,
        async () => ((await status.count()) > 0 ? await status.getAttribute("aria-label") : null),
        (label) => label?.includes(text) === true,
      );
    const rowsAround = () =>
      lines.last().evaluate((element) => {
        const rows = Array.from(document.querySelectorAll("[data-chat-search-message]"));
        const at = rows.indexOf(element);
        return {
          before: rows[at - 1]?.textContent ?? "",
          after: rows.slice(at + 1).map((row) => row.getAttribute("data-chat-search-message")),
        };
      });
    const answerId = () =>
      page.evaluate(
        (id) =>
          window.daniDex.agent.readConversation(id).then((snapshot) => {
            const last = snapshot.messages.findLast((message) => message.author === "assistant" && message.text.trim());
            return last?.status === "completed" ? last.id : null;
          }),
        agentId,
      );

    const linesBefore = await lines.count();
    const prompt = `List the folder ${crypto.randomUUID()}`;
    await send(prompt);
    await waitFor(
      page,
      "one new line",
      () => lines.count(),
      (count) => count === linesBefore + 1,
    );
    assert.ok((await rowsAround()).before.includes(prompt), "The line does not stand under the message of the person.");
    passed("The turn has its line from the start, under the message of the person.");

    await statusHas(english("chat.activity.waitingForApproval"));
    assert.ok((await line.innerText()).includes(english("uiBlock.status.waiting")));
    const allow = page.getByRole("button", { name: english("prompt.approval.allow"), exact: true });
    await allow.waitFor({ timeout: WAIT_MS });
    passed("The line says that it waits, and the approval card is there.");

    await allow.click();
    await statusHas(english("chat.work.write"));
    assert.equal(await lines.count(), linesBefore + 1);
    assert.ok((await rowsAround()).before.includes(prompt), "The line moved away from the message of the person.");
    passed("The line stays in its place while the agent writes.");

    const counted = english("chat.steps.count", { count: COMMANDS });
    await statusHas(english("chat.work.doneAfter", { count: counted }));
    assert.equal(await lines.count(), linesBefore + 1);
    assert.ok((await line.innerText()).includes(counted));
    passed("The finished line says how many steps the turn had.");
    await waitFor(
      page,
      "the answer under the line",
      async () => ({ answer: await answerId(), rows: await rowsAround() }),
      ({ answer, rows }) => answer !== null && rows.before.includes(prompt) && rows.after.includes(answer),
    );
    passed("The answer stands under the same line, and the line did not move.");

    await line.getByRole("button", { name: english("chat.steps.show"), exact: true }).press("Enter");
    await line.getByRole("button", { name: english("chat.steps.hide"), exact: true }).press("Enter");
    await line.getByRole("button", { name: english("chat.steps.show"), exact: true }).waitFor();
    passed("Enter opens and closes the steps.");

    assert.ok((await results.last().innerText()).includes(english("prompt.approval.result.allowed")));
    assert.equal(await results.last().getByRole("button").count(), 0, "Allow must not offer Undo.");
    passed("One line stands in place of the card after Allow, with no Undo.");

    await line.getByRole("button", { name: english("chat.trace.title"), exact: true }).click();
    const trace = page.getByRole("dialog");
    await trace.waitFor();
    await page.keyboard.press("Escape");
    await trace.waitFor({ state: "detached" });
    passed("The trace opens from the line.");

    await send(`Stop this one ${crypto.randomUUID()}`);
    await waitFor(
      page,
      "a second line",
      () => lines.count(),
      (count) => count === linesBefore + 2,
    );
    await statusHas(english("chat.activity.waitingForApproval"));
    const turnId = await page.evaluate(
      (id) => window.daniDex.agent.readConversation(id).then((snapshot) => snapshot.activeTurnId),
      agentId,
    );
    assert.ok(turnId, "The second turn does not run.");
    await page.evaluate((input) => window.daniDex.agent.interrupt(input), { agentId, turnId });
    await statusHas(english("chat.work.stopped"));
    assert.equal(await lines.count(), linesBefore + 2);
    passed("A stopped turn keeps its line and says that it stopped.");

    const asksFirst = agentPermissionUpdate(agentId, "ask");
    await page.evaluate((input) => window.daniDex.agent.updateAgentAdminSettings(input), asksFirst);
    const resultsBefore = await results.count();
    await send(`Always allow this one ${crypto.randomUUID()}`);
    await statusHas(english("chat.activity.waitingForApproval"));
    const always = page.getByRole("button", { name: english("prompt.approval.alwaysAllow"), exact: true });
    await always.click();
    const confirm = page.getByRole("alertdialog");
    await confirm.waitFor();
    await confirm.getByRole("button", { name: english("prompt.approval.alwaysAllow"), exact: true }).click();
    await waitFor(
      page,
      "one more result line",
      () => results.count(),
      (count) => count === resultsBefore + 1,
    );
    const modeButton = (mode: "ask" | "bypass") =>
      page
        .getByRole("button", {
          name: english("composer.mode.label", { mode: english(`composer.mode.${mode}`) }),
          exact: true,
        })
        .first();
    const undo = results.last().getByRole("button", { name: english("menu.undo"), exact: true });
    await undo.waitFor();
    assert.equal(agentPermissionLevel(await permissionLevel()), "full");
    await modeButton("bypass").waitFor({ timeout: WAIT_MS });
    passed("Always allow asks first, gives the agent full access, sets the mode to Full access and shows Undo.");
    await undo.click();
    await undo.waitFor({ state: "detached" });
    assert.equal(agentPermissionLevel(await permissionLevel()), "ask");
    await modeButton("ask").waitFor({ timeout: WAIT_MS });
    passed("Undo sets the agent back to Request approval, and the message box shows it.");

    logger.info(writeReport(NAME, { generatedAt: new Date().toISOString(), agentId, checks }));
  } finally {
    await session.close();
  }
}
