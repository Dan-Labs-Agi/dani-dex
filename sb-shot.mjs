import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const outDir = process.env.SHOTS ?? "/home/som/shots";
const tag = process.env.TAG ?? "before";
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });

const stories = [
  ["settings-agentimport--sources", "import-sources"],
  ["settings-agentimport--intro", "import-intro"],
  ["settings-agentimport--review", "import-review"],
];

for (const [id, name] of stories) {
  const url = `http://127.0.0.1:6006/iframe.html?id=${id}&viewMode=story`;
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${outDir}/${tag}-${name}.png`, fullPage: true });
  console.log("shot", tag, name);
}
await browser.close();
