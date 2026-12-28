import assert from "node:assert/strict";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, delimiter, join, resolve } from "node:path";
import { LOCAL_SERVER_ID } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { developmentInstanceIdForWorktree } from "../../../src/main/development/development-profile";
import { seedDevelopmentState } from "../../dev/seed-dev-state";
import { ensureBenchAuthApi, signInBenchAccount } from "../../dev-automation/bench-auth";
import { type BenchApp, launchBenchApp } from "../../dev-automation/bench-launch";
import { verifyBrowserOwnership } from "../../dev-automation/cdp-client";
import { installFakeAgent } from "../../provider-fakes/host";

const NAME = "answer-links-e2e";
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".dani-build", NAME);
const HOME = join(OUT, "home");
const APP_DATA = join(HOME, ".config");
const BIN = join(OUT, "bin");
const STEPS_FILE = join(OUT, "steps.json");
const OPENED_FILE = join(OUT, "opened.txt");
const INSTANCE_ID = developmentInstanceIdForWorktree(`${ROOT}#${NAME}`);
const AGENT_ID = "chief";
const MODEL = "gpt-5.5";
const WAIT_MS = 60_000;

const MAP = "https://one.example/map?day=1";
const NOTES = "https://two.example/notes";
const QUESTION = `Compare ${MAP} and ${NOTES} for me.`;
const FILES = [
  "steps.txt",
  "meeting notes.md",
  "raport końcowy.pdf",
  "Terms & Conditions.pdf",
  "notes; final.md",
  "Copy of report.csv",
  "Open questions.md",
  "Set-Up guide.md",
  "./My Docs/plan.md",
  "../shared files/list.md",
];
const COMMANDS = [
  "echo all > steps.txt",
  "cat steps.txt",
  "$ cat steps.txt",
  "cd docs && cat steps.txt",
  "mytool --out steps.txt",
  "./run.sh steps.txt",
  "NODE_ENV=production node server.js",
  "type steps.txt",
  "Test-Path steps.txt",
  "Rename-Item steps.txt old.txt",
  "Start-Process page.html",
  '"C:\\Program Files\\x\\y.exe" steps.txt',
];
const inCode = (texts: readonly string[]) => texts.map((text) => `\`${text}\``).join(", ");
const ONE_LINK = `Only [the first page](${MAP}) has all steps. Run ${inCode(COMMANDS)}. The files are ${inCode(FILES)}.`;
const UPDATE = `I read [both pages](${MAP}) now, also ${NOTES} here.`;
const ANSWER = `Start with [the harbour map](${MAP}). The notes are at ${NOTES}, and [the same page](${MAP}) shows the way back.

${"The ferry leaves each hour, and the walk along the water takes ten minutes. ".repeat(10).trim()}`;
const LOOKS = [
  { name: "dark", appearance: "dark", language: "en", direction: "ltr" },
  { name: "light", appearance: "light", language: "en", direction: "ltr" },
  { name: "right-to-left", appearance: "dark", language: "ar", direction: "rtl" },
] as const;

const english = translateFor("en");
const logger = createDaniDexLogger(NAME);

interface Session {
  app: BenchApp;
  browser: Browser;
  page: Page;
}

interface Step {
  say?: string;
  startPhase?: string;
  phase?: string;
  tool?: string;
}

async function until<T>(label: string, read: () => Promise<T | null>): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out: ${label}.`);
    await new Promise<void>((done) => setTimeout(done, 40));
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
    return { app, browser, page };
  } catch (error) {
    await app.stop();
    throw error;
  }
}

async function writeLinkOpener(): Promise<void> {
  assert.equal(process.platform, "linux", "This check catches opened links with its own xdg-open, so it needs Linux.");
  await mkdir(BIN, { recursive: true });
  const opener = join(BIN, "xdg-open");
  await writeFile(opener, `#!/bin/sh\nprintf '%s\\n' "$1" >> ${JSON.stringify(OPENED_FILE)}\n`);
  await chmod(opener, 0o755);
}

const rowLinks = (message: Locator) => message.locator(".message-answer-links a");
const textLinks = (message: Locator) => message.locator(".message-markdown a");
const chips = (message: Locator) => message.locator(".message-link-chip");
const addresses = (links: Locator) => links.evaluateAll((all) => all.map((link) => link.getAttribute("href")));

const working = (page: Page) =>
  page.evaluate(
    (id) => window.daniDex.agent.readConversation(id).then((conversation) => conversation.activeTurnId !== null),
    AGENT_ID,
  );

async function ask(page: Page, text: string, steps: Step[]): Promise<void> {
  await writeFile(STEPS_FILE, JSON.stringify(steps));
  await page.evaluate((input) => window.daniDex.agent.sendMessage(input).then(() => null), {
    agentId: AGENT_ID,
    text,
  });
}

async function messageWith(page: Page, text: string): Promise<Locator> {
  const input = { id: AGENT_ID, start: text.slice(0, 12) };
  const messageId = await until(`the message "${input.start}"`, () =>
    page.evaluate(
      ({ id, start }) =>
        window.daniDex.agent
          .readConversation(id)
          .then(({ messages }) => messages.findLast((message) => message.text.startsWith(start))?.id ?? null),
      input,
    ),
  );
  const message = page.locator(`[data-chat-search-message=${JSON.stringify(messageId)}]`);
  await textLinks(message).first().waitFor({ timeout: WAIT_MS });
  return message;
}

const done: string[] = [];
function pass(step: string): void {
  done.push(step);
  logger.info(`Passed: ${step}`);
}

async function checkAnswer(page: Page): Promise<Locator> {
  await ask(page, "Which page has all steps?", [{ say: ONE_LINK, startPhase: "final_answer", phase: "final_answer" }]);
  const oneLink = await messageWith(page, ONE_LINK);
  await until("the end of the first answer", async () => ((await working(page)) ? null : true));
  assert.deepEqual(await oneLink.locator("code").allTextContents(), COMMANDS, "A command line is a link.");
  for (const file of FILES)
    await oneLink
      .getByRole("button", { name: english("chat.file.openWorkspace", { name: basename(file) }), exact: true })
      .waitFor({ timeout: WAIT_MS });
  pass("A file name is a file link, also with spaces. A command line with a file name is not.");

  await ask(page, QUESTION, [
    { say: UPDATE, startPhase: "final_answer", phase: "commentary" },
    { tool: "cat notes.md" },
    { say: ANSWER, startPhase: "final_answer", phase: "final_answer" },
  ]);
  const answer = await messageWith(page, ANSWER);
  const rowWhileWritten = await rowLinks(answer).count();
  assert.ok(await working(page), "The answer ended before the check of the running answer.");
  assert.equal(rowWhileWritten, 0, "The row shows before the answer is complete.");
  pass("An answer that the agent still writes has no row.");

  await until("the row of the answer", async () => ((await rowLinks(answer).count()) > 0 ? true : null));
  assert.ok(!(await working(page)), "The row shows before the turn ends.");
  assert.deepEqual(await addresses(rowLinks(answer)), [MAP, NOTES]);
  const names = await rowLinks(answer).allTextContents();
  assert.ok(names[0]?.includes("one.example") && names[0].includes("the harbour map"), "The first name is wrong.");
  assert.ok(names[1]?.includes("two.example/notes"), "The second name is wrong.");
  await answer.getByText(english("chat.answerLinks.title"), { exact: true }).waitFor({ timeout: WAIT_MS });
  pass("Three links to two addresses show as two links in the row, in the order of the text.");

  assert.deepEqual(await addresses(textLinks(answer)), [MAP, NOTES, MAP]);
  assert.equal(await chips(answer).count(), 3);
  pass("Each link in the text of the answer has its chip, at its own place.");

  const update = await messageWith(page, UPDATE);
  const person = await messageWith(page, QUESTION);
  for (const [label, message, links, shownChips] of [
    ["one link", oneLink, 1, 1],
    ["a short update", update, 2, 0],
    ["the message of the person", person, 2, 0],
  ] as const) {
    assert.equal(await textLinks(message).count(), links, `${label}: the links in the text`);
    assert.equal(await chips(message).count(), shownChips, `${label}: the chips`);
    assert.equal(await rowLinks(message).count(), 0, `${label}: the row`);
  }
  pass("One link has no row. A short update and the message of the person have no row and no chip.");
  return answer;
}

async function checkSearch(page: Page): Promise<void> {
  await page.keyboard.press("Control+f");
  await page.getByRole("searchbox", { name: english("chat.search.input"), exact: true }).fill("the harbour map");
  const inRow = await until("the search result", () =>
    page.evaluate(() => {
      const found = CSS.highlights.get("dani-dex-chat-search-results");
      if (!found) return null;
      return Array.from(found, (range) =>
        Boolean(range.startContainer.parentElement?.closest(".message-answer-links")),
      );
    }),
  );
  assert.deepEqual(inRow, [false], "The search finds the words in the text once, and not in the row.");
  await page.keyboard.press("Escape");
  pass("The chat search does not count the row.");
}

async function checkIcons(page: Page, icons: readonly string[]): Promise<void> {
  assert.equal(icons.join(" "), "", "A site icon loads while remote content is off.");
  await page.evaluate(
    (serverId) => window.daniDex.hostAdmin.setRemoteChatContent(true, serverId).then(() => null),
    LOCAL_SERVER_ID,
  );
  await until("the icons of both sites", async () =>
    [MAP, NOTES].every((link) => icons.includes(`${new URL(link).origin}/favicon.ico`)) ? true : null,
  );
  pass("A site icon loads only when remote content is on.");
}

async function checkClick(answer: Locator): Promise<void> {
  await rowLinks(answer).nth(1).click();
  const opened = await until("the opened address", async () => {
    const lines = await readFile(OPENED_FILE, "utf8").catch(() => "");
    return lines.endsWith("\n") ? lines.trim().split("\n") : null;
  });
  const pages = opened.map((address) => new URL(address)).map(({ origin, pathname }) => `${origin}${pathname}`);
  assert.deepEqual(pages, [NOTES], "The click opens another address.");
  pass("A click in the row opens its own address.");
}

async function checkLooks(page: Page, answer: Locator): Promise<void> {
  for (const { name, appearance, language, direction } of LOOKS) {
    await page.evaluate(
      (look) =>
        Promise.all([
          window.daniDex.setAppAppearancePreference({ appearance: look.appearance, palette: null }),
          window.daniDex.setAppLanguagePreference({ language: look.language }),
        ]).then(() => null),
      { appearance, language },
    );
    await page.waitForFunction(
      ([scheme, dir]) =>
        document.documentElement.dataset.daniColorScheme === scheme && document.documentElement.dir === dir,
      [appearance, direction] as const,
      { timeout: WAIT_MS },
    );
    assert.deepEqual(await addresses(rowLinks(answer)), [MAP, NOTES]);
    await page.screenshot({ path: join(OUT, `${name}.png`), animations: "disabled" });
  }
  pass("The row keeps its links in dark, in light and in a right-to-left language. The pictures are for a person.");
}

async function run(page: Page): Promise<void> {
  const icons: string[] = [];
  await page.route("**/favicon.ico", (route) => {
    icons.push(route.request().url());
    return route.fulfill({ status: 404 });
  });
  await page.evaluate(() => window.daniDex.setAppLanguagePreference({ language: "en" }).then(() => null));
  await page.locator(`[data-chat-id="${AGENT_ID}"] button`).first().click({ timeout: WAIT_MS });
  const answer = await checkAnswer(page);
  await checkSearch(page);
  await checkIcons(page, icons);
  await checkClick(answer);
  await checkLooks(page, answer);
}

async function main(): Promise<void> {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(APP_DATA, { recursive: true });
  await writeLinkOpener();
  await writeFile(STEPS_FILE, "[]");
  await seedDevelopmentState({
    homeDirectory: HOME,
    appDataRoot: APP_DATA,
    instanceId: INSTANCE_ID,
    agentModel: { provider: "codex", model: MODEL, reasoningEffort: "low" },
  });
  const codex = join(BIN, "codex");
  await installFakeAgent(codex, "codex-stream", { FAKE_STEPS_FILE: STEPS_FILE, FAKE_MODEL: MODEL });
  const auth = await ensureBenchAuthApi(ROOT, OUT, logger);
  let session: Session | null = null;
  let failure: string | null = null;
  try {
    session = await start({
      HOME,
      PATH: [BIN, process.env.PATH].join(delimiter),
      XDG_CONFIG_HOME: APP_DATA,
      HERMES_HOME: join(HOME, ".hermes"),
      DANI_HERMES_ROOT: join(HOME, "hermes"),
      CODEX_HOME: join(HOME, ".codex"),
      DANI_DEX_CODEX_PATH: codex,
      DANI_DEX_AUTH_API_URL: auth.url,
    });
    await run(session.page);
  } catch (error) {
    failure = error instanceof Error ? (error.stack ?? error.message) : String(error);
    await session?.page.screenshot({ path: join(OUT, "failure.png") }).catch(() => undefined);
    throw error;
  } finally {
    if (session) {
      await session.browser.close().catch(() => undefined);
      await session.app.stop();
    }
    await auth.stop();
    const report = { createdAt: new Date().toISOString(), passed: failure === null, steps: done, failure };
    await writeFile(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    logger.info(`Report: ${join(OUT, "report.json")}`);
  }
}

await main();
