// Proves the first-paint check can fail.
//
// A gate whose launch smoke has never failed has not been shown to work, and a check that passes
// everything is worse than no check because it is believed. This builds two tiny Electron apps - one
// whose renderer mounts nothing, one that paints - and asserts the probe rejects the first and
// accepts the second. It needs no packaged Dani build, so it runs on a Linux runner in seconds.
//
// Usage: node scripts/checks/verify-first-paint-self-test.mjs

import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const electronPath = require("electron");
const probe = join(import.meta.dirname, "verify-first-paint.mjs");

const root = mkdtempSync(join(tmpdir(), "dani-first-paint-self-test-"));
const failures = [];

function makeApp(name, body) {
  const directory = join(root, name);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "main.js"),
    `const { app, BrowserWindow } = require("electron");
const { join } = require("node:path");
app.whenReady().then(() => {
  const window = new BrowserWindow({ show: true, width: 900, height: 700 });
  window.loadFile(join(__dirname, "index.html"));
});
app.on("window-all-closed", () => app.quit());
`,
  );
  writeFileSync(join(directory, "index.html"), `<!doctype html><html><body>${body}</body></html>`);
  writeFileSync(join(directory, "package.json"), '{ "name": "first-paint-probe", "main": "main.js" }\n');
  const launcher = join(directory, "launch");
  writeFileSync(launcher, `#!/bin/sh\nexec "${electronPath}" --no-sandbox "$@" "${directory}"\n`);
  chmodSync(launcher, 0o755);
  return launcher;
}

async function runProbe(launcher) {
  return await new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [probe, "--executable", launcher, "--timeout-ms", "30000", "--settle-ms", "2000"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("exit", (code) => resolve({ code, stdout, stderr }));
  });
}

const blank = await runProbe(makeApp("blank", '<div id="root"></div>'));
if (blank.code === 0) {
  failures.push(`the probe passed a window that painted nothing: ${blank.stdout.trim()}`);
} else if (!blank.stderr.includes("never painted")) {
  failures.push(`the probe failed the blank window for the wrong reason: ${blank.stderr.trim()}`);
}

const painted = await runProbe(makeApp("painted", '<div id="root"><p>Dani is here</p></div>'));
if (painted.code !== 0) {
  failures.push(`the probe failed a window that painted: ${painted.stderr.trim()}`);
}

rmSync(root, { recursive: true, force: true });

if (failures.length > 0) {
  for (const failure of failures) process.stderr.write(`First-paint self-test: ${failure}\n`);
  process.exit(1);
}
process.stdout.write("First-paint self-test: the probe rejects a blank window and accepts a painted one.\n");
