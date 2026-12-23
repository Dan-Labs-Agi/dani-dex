import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const [cdpPort, persona = "Product Manager"] = process.argv.slice(2);
assert.ok(cdpPort, "Pass the CDP port of a signed-in test app, and a persona name if you want a different one.");

const out = join(resolve(import.meta.dirname, ".."), ".openbot-build", "persona-e2e");
await mkdir(out, { recursive: true });
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
try {
  const page = browser
    .contexts()[0]
    ?.pages()
    .find((candidate) => ["/", "/index.html"].includes(new URL(candidate.url()).pathname));
  assert.ok(page);
  const agents = () => page.evaluate(() => window.openbot.agent.listAgents());
  const before = new Set((await agents()).map((agent) => agent.id));
  await page.getByRole("button", { name: "Marketplace", exact: true }).click();
  await page.getByText("Personas", { exact: true }).first().click();
  const started = Date.now();
  await page.getByRole("button", { name: `Start ${persona} agent`, exact: true }).click();
  await page.getByRole("textbox", { name: `Message ${persona}` }).waitFor();
  const agent = (await agents()).find((candidate) => !before.has(candidate.id));
  assert.ok(agent, "The app did not make a new agent.");
  assert.equal(agent.name, persona);

  const deadline = Date.now() + 90_000;
  let answer: string | undefined;
  let failure: string | undefined;
  while (!answer && !failure && Date.now() < deadline) {
    await page.waitForTimeout(500);
    const { messages } = await page.evaluate(
      (agentId) => window.openbot.agent.readConversationPage({ agentId, anchor: { type: "latest" }, limit: 20 }),
      agent.id,
    );
    failure = messages.find((message) => message.status === "failed")?.text;
    answer = messages.find(
      (message) =>
        message.author === "assistant" && message.status === "completed" && message.itemType !== "commentary",
    )?.text;
  }
  await page.screenshot({ path: join(out, "persona.png") });
  assert.equal(failure, undefined);
  assert.ok(answer, "The persona did not answer in 90 seconds.");
  assert.doesNotMatch(answer, /^Dani is busy|HTTP \d{3}/u);
  const report = {
    persona,
    provider: agent.provider,
    model: agent.model,
    seconds: (Date.now() - started) / 1000,
    answer,
  };
  await writeFile(join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report)}\n`);
} finally {
  await browser.close();
}
