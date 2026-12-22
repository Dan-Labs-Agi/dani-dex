import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";

const [cdpPort, driverSocket] = process.argv.slice(2);
assert.ok(cdpPort && driverSocket, "Pass the isolated dev app CDP port and its running Computer Use daemon socket.");
assert.equal(process.platform, "linux");
assert.ok(process.env.DISPLAY);

const root = resolve(import.meta.dirname, "..");
const out = join(root, ".openbot-build", "computer-use-goal-e2e");
await mkdir(out, { recursive: true });
const prefix = await mkdtemp(join(out, "run-"));
const socketDir = join(prefix, "cua");
await mkdir(socketDir);
await symlink(driverSocket, join(socketDir, "driver.sock"));

const fixtureTitle = "Dani Computer Use E2E";
const fixture = spawn("xmessage", ["-title", fixtureTitle, "-buttons", "Accept:42", "Computer Use test window"]);
const fixtureExit = once(fixture, "exit");
const bridge = spawn("node", [join(root, "gateway/src/browser-bridge.mjs")], {
  env: { ...process.env, DANI_PREFIX: prefix, BRIDGE_PORT: "", BRIDGE_LOG: join(prefix, "bridge.log") },
  stdio: ["pipe", "pipe", "inherit"],
});
const output = createInterface(bridge.stdout);
const replies = output[Symbol.asyncIterator]();
let id = 0;

interface DriverInput {
  pid?: number;
  window_id?: number;
  query?: string;
  x?: number;
  y?: number;
  delivery_mode?: "foreground";
}

interface DesktopReply {
  result: { isError?: boolean; content: { text: string }[] };
}

async function desktop(tool: string, args: DriverInput = {}) {
  bridge.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id: ++id,
      method: "tools/call",
      params: { name: "desktop_call", arguments: { app: "computer-use-test", tool, args: JSON.stringify(args) } },
    })}\n`,
  );
  const reply = await replies.next();
  assert.ok(!reply.done);
  const parsed: DesktopReply = JSON.parse(reply.value);
  return parsed.result;
}

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
try {
  const page = browser
    .contexts()[0]
    ?.pages()
    .find((candidate) => ["/", "/index.html"].includes(new URL(candidate.url()).pathname));
  assert.ok(page);
  await page.waitForFunction(() => typeof window.openbot?.agent?.sendMessage === "function");
  const computerUseStatus = await page.evaluate(async () => (await window.openbot.computerUse.getState()).status);
  assert.equal(computerUseStatus, "ready");
  const providerPhase = await page.evaluate(async () => (await window.openbot.agent.getStatus()).phase);
  const textbox = page.getByRole("textbox", { name: "Message Chief" });
  const send = page.getByRole("button", { name: "Send message", exact: true });
  const goalResults = [
    { command: "/goal", answer: "No goal is set. Set one with /goal <what you want done>." },
    { command: "/goal clear", answer: "No goal was set." },
  ];
  for (const { command, answer } of goalResults) {
    const previous = await page.getByText(answer, { exact: true }).count();
    await textbox.fill(command);
    await send.click();
    await page.getByText(answer, { exact: true }).nth(previous).waitFor();
  }

  let target: { pid: number; window_id: number; width: number; height: number } | undefined;
  const deadline = Date.now() + 5_000;
  while (!target && Date.now() < deadline) {
    const listed = await desktop("list_windows");
    assert.ok(!listed.isError, listed.content[0]?.text);
    target = JSON.parse(listed.content[0]?.text ?? "{}").windows.find(
      (window: { title: string }) => window.title === fixtureTitle,
    );
    if (!target) await wait(50);
  }
  assert.ok(target, "The Computer Use window list did not contain the test window.");
  const { pid, window_id, height } = target;
  const read = await desktop("get_window_state", { pid, window_id, query: "Accept" });
  assert.ok(!read.isError, read.content[0]?.text);
  const invalid = await desktop("click", {});
  assert.equal(invalid.isError, true);
  const click = await desktop("click", { pid, window_id, x: 28, y: height - 12, delivery_mode: "foreground" });
  assert.ok(!click.isError, click.content[0]?.text);
  const [exitCode] = await Promise.race([
    fixtureExit,
    wait(5_000).then(() => {
      throw new Error("The click did not close the test window.");
    }),
  ]);
  assert.equal(exitCode, 42);
  const report = {
    computerUseStatus,
    providerPhase,
    goalAnswers: goalResults,
    desktopWindowRead: true,
    invalidClickRefused: true,
    desktopClickExitCode: exitCode,
  };
  await writeFile(join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report)}\n`);
} finally {
  output.close();
  bridge.kill();
  fixture.kill();
  await browser.close();
  await rm(prefix, { recursive: true, force: true });
}
