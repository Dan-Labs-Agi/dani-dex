// Launches a packaged Dani build and proves the window a user would see actually painted.
//
// `verify:package` already proves the app starts and the renderer talks to main. It cannot see the
// failure that has cost installs before: a window that opens and stays blank because the renderer
// threw while mounting. This script reads the document the renderer produced, so a build that
// packages and launches but paints nothing fails the gate instead of shipping.
//
// Usage: node scripts/checks/verify-first-paint.mjs --dist dist [--timeout-ms 120000] [--settle-ms 8000]

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};

const dist = option("dist", "dist");
const executableOption = option("executable", null);
const extraArgs = args.flatMap((arg, index) => (arg === "--extra-arg" ? [args[index + 1]] : []));
const timeoutMs = Number(option("timeout-ms", "120000"));
const settleMs = Number(option("settle-ms", "8000"));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  process.stderr.write(`First-paint check failed: ${message}\n`);
  process.exit(1);
}

function locateExecutable() {
  if (executableOption) return executableOption;
  const candidates =
    process.platform === "darwin"
      ? [`${dist}/mac-arm64/dani-dex.app/Contents/MacOS/dani-dex`, `${dist}/mac/dani-dex.app/Contents/MacOS/dani-dex`]
      : process.platform === "win32"
        ? [`${dist}/win-unpacked/dani-dex.exe`]
        : [`${dist}/linux-unpacked/dani-dex`];
  const found = candidates.find((path) => existsSync(path));
  if (!found) fail(`no packaged executable under ${dist} (looked for ${candidates.join(", ")})`);
  return found;
}

async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function devtoolsPage(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${String(port)}/json/list`);
    if (!response.ok) return null;
    const targets = await response.json();
    return targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl) ?? null;
  } catch {
    return null;
  }
}

async function readDocument(page) {
  return await new Promise((resolve, reject) => {
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("the renderer did not answer within 20s"));
    }, 20_000);
    socket.addEventListener("open", () => {
      socket.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: {
            returnByValue: true,
            expression: `(() => {
              const root = document.getElementById("root") ?? document.body;
              const text = (document.body.innerText ?? "").trim();
              return JSON.stringify({
                children: root ? root.childElementCount : 0,
                text: text.length,
                title: document.title,
                paints: performance.getEntriesByType("paint").length,
              });
            })()`,
          },
        }),
      );
    });
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== 1) return;
      clearTimeout(timer);
      socket.close();
      if (message.error) {
        reject(new Error(`Runtime.evaluate failed: ${JSON.stringify(message.error)}`));
        return;
      }
      try {
        resolve(JSON.parse(message.result.result.value));
      } catch {
        reject(new Error(`the renderer returned an unreadable document: ${JSON.stringify(message.result)}`));
      }
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("the DevTools socket closed before the renderer answered"));
    });
  });
}

function painted(document) {
  return document.children > 0 && document.text > 0;
}

const executable = locateExecutable();
const userDataDir = mkdtempSync(join(tmpdir(), "dani-first-paint-"));
const port = await freePort();
const child = spawn(
  executable,
  [
    ...extraArgs,
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${String(port)}`,
    "--use-mock-keychain",
    "--no-first-run",
  ],
  { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" } },
);

let stderr = "";
child.stderr.setEncoding("utf8");
child.stderr.on("data", (chunk) => {
  stderr = `${stderr}${chunk}`.slice(-4_000);
});

let exited = null;
child.once("exit", (code, signal) => {
  exited = signal ?? `code ${String(code)}`;
});

const cleanup = () => {
  if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  try {
    // Windows keeps a killed app's file handles for a moment, so the directory refuses to go on the
    // first try. Retrying is enough there, and a leftover temporary directory is never a reason to
    // fail a launch check.
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch {
    // Leave it for the runner to sweep.
  }
};
process.once("exit", cleanup);

const deadline = Date.now() + timeoutMs;
let page = null;
while (!page) {
  if (exited) fail(`the packaged app exited during launch (${exited}): ${stderr.trim()}`);
  if (Date.now() > deadline) fail(`no DevTools page appeared within ${String(timeoutMs)}ms: ${stderr.trim()}`);
  page = await devtoolsPage(port);
  if (!page) await delay(500);
}

let document = null;
while (!document || !painted(document)) {
  if (exited) fail(`the packaged app exited before it painted (${exited}): ${stderr.trim()}`);
  if (Date.now() > deadline) {
    fail(
      `the window never painted: ${JSON.stringify(document)} after ${String(timeoutMs)}ms. ` +
        `A blank window means the renderer mounted nothing. ${stderr.trim()}`,
    );
  }
  document = await readDocument(page).catch(() => null);
  if (!document || !painted(document)) await delay(500);
}

// A window that paints and then dies, or that throws once the first data arrives, is the other
// shape of the same failure. Give it the settle window a user's first seconds take.
await delay(settleMs);
if (exited) fail(`the packaged app exited ${String(settleMs)}ms after it painted (${exited}): ${stderr.trim()}`);
const settled = await readDocument(page).catch(() => null);
if (!settled || !painted(settled)) {
  fail(`the window went blank after it painted: ${JSON.stringify(settled)}. ${stderr.trim()}`);
}

const tracePath = join(userDataDir, "logs", "trace.ndjson");
if (existsSync(tracePath)) {
  const crash = readFileSync(tracePath, "utf8")
    .split("\n")
    .find((line) => line.includes('"kind":"crash"'));
  if (crash) fail(`the app recorded a crash while it ran: ${crash}`);
}

process.stdout.write(
  `First paint: ${String(document.children)} root children, ${String(document.text)} characters, ` +
    `title "${document.title}", still up after ${String(settleMs)}ms.\n`,
);
cleanup();
process.exit(0);
