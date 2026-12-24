import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { createDaniDexLogger } from "@dani-dex/logging";
import { assertMutationAllowed, connectToDevApp } from "../../dev-automation/cdp-client";
import { readDevInstanceRecords } from "../../dev-automation/instance-registry";

const instance = readDevInstanceRecords().find(
  (record) => record.service === "app" && resolve(record.projectRoot) === resolve(process.cwd()),
);
assert.ok(instance, "Start this checkout's dev app with bun run dev.");
assertMutationAllowed({
  command: "composer-folder-strip-e2e",
  allowMutations: process.argv.includes("--allow-mutations"),
  instanceNamed: true,
  target: instance.instanceId,
});
const session = await connectToDevApp(instance.remoteDebuggingPort, createDaniDexLogger("composer-folder-strip-e2e"), {
  expectedRendererPort: instance.rendererPort,
  ownerPid: instance.pid,
});
const out = resolve(".dani-build/composer-folder-strip-e2e");
const website = resolve(out, "folders/Website");
const invoices = resolve(out, "folders/Invoices");
mkdirSync(website, { recursive: true });
mkdirSync(invoices, { recursive: true });
const results: string[] = [];
let passed = false;
const page = session.page;
page.setDefaultTimeout(15_000);

const strip = page.locator(".composer-strip");
const menu = page.getByRole("menu", { name: "Work in a folder", exact: true });
const trigger = strip.getByRole("button", { name: /^Work in a folder/u });
const row = (name: string) => menu.getByRole("menuitemcheckbox", { name, exact: true });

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

let restore: (() => Promise<void>) | undefined;
try {
  const all = await agents();
  let empty: (typeof all)[number] | undefined;
  for (const agent of all) {
    await page
      .getByRole("navigation", { name: "Chat list", exact: true })
      .getByRole("button", { name: new RegExp(`^${RegExp.escape(agent.name)},`, "u") })
      .click();
    await page.getByRole("textbox", { name: `Message ${agent.name}`, exact: true }).waitFor();
    if ((await folders(agent.id)).length > 0) continue;
    if (
      await trigger.waitFor({ timeout: 3_000 }).then(
        () => true,
        () => false,
      )
    ) {
      empty = agent;
      break;
    }
    assert.equal(await strip.count(), 0);
  }
  const other = all.find((agent) => agent.id !== empty?.id && (agent.additionalFolders ?? []).length === 0);
  assert.ok(empty && other, "This test needs an agent with an empty chat and one more agent, both without folders.");
  const agentId = empty.id;
  restore = async () => {
    for (const id of [agentId, other.id])
      for (const path of await folders(id))
        if (path === website || path === invoices) await change("removeAgentFolder", id, path);
  };

  await buttonShows("Work in a folder");
  await buttonShows("Connect apps");
  await trigger.click();
  assert.equal(await row("No folder").getAttribute("aria-checked"), "true");
  assert.equal(await menu.getByRole("menuitem").last().textContent(), "New folder…");
  const menuBox = await menu.boundingBox();
  const buttonBox = await trigger.boundingBox();
  assert.ok(menuBox && buttonBox && menuBox.y + menuBox.height <= buttonBox.y);
  await page.screenshot({ path: resolve(out, "no-folder.png") });
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" });
  assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);
  results.push("The menu opens upward, marks No folder, and gives the focus back after Escape.");

  await change("addAgentFolder", other.id, website);
  await trigger.click();
  assert.equal(await row("Website").getAttribute("aria-checked"), "false");
  await row("Website").focus();
  await change("addAgentFolder", other.id, invoices);
  await row("Invoices").waitFor();
  assert.equal(await row("Website").evaluate((element) => element === document.activeElement), true);
  results.push("A row keeps the focus when the folder list changes while the menu is open.");
  await row("Website").click();
  await buttonShows("Website");
  assert.deepEqual(await folders(agentId), [website]);
  results.push("A folder of another agent is in the menu. A click adds it, and the button shows its name.");

  await trigger.click();
  await row("Invoices").click();
  await buttonShows("2 folders");
  await trigger.click();
  await page.screenshot({ path: resolve(out, "two-folders.png") });
  await row("Invoices").click();
  await buttonShows("Website");
  assert.deepEqual(await folders(agentId), [website]);
  results.push("The button shows the count. A click on a marked folder takes only that folder away.");

  await change("addAgentFolder", agentId, invoices);
  await buttonShows("2 folders");
  await trigger.click();
  await row("No folder").click();
  const question = page.getByRole("alertdialog", { name: `Remove 2 folders from ${empty.name}?`, exact: true });
  await question.getByRole("button", { name: "Cancel", exact: true }).click();
  await question.waitFor({ state: "hidden" });
  assert.deepEqual((await folders(agentId)).map((path) => basename(path)).sort(), ["Invoices", "Website"]);
  await trigger.click();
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

  passed = true;
} finally {
  await restore?.();
  rmSync(resolve(out, "folders"), { recursive: true, force: true });
  writeFileSync(resolve(out, "report.json"), `${JSON.stringify({ results, passed }, null, 2)}\n`);
  await session.close();
}
process.stdout.write(`${JSON.stringify({ results, passed }, null, 2)}\n`);
