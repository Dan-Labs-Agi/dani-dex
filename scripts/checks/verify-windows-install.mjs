// Installs the Windows installer that is actually published, then proves the app it installed paints.
//
// The gate already proves the packaged app launches from dist/win-unpacked. That is not the claim a
// user needs before a release: they run an installer. This script downloads the published .exe,
// checks it against the beta feed, installs it silently, and hands the installed executable to the
// same first-paint check the gate uses. If the NSIS install step is broken, this fails.
//
// Usage: node scripts/checks/verify-windows-install.mjs --manifest https://dl.dani.danlab.dev/desktop/beta.yml
//        [--install-dir C:\dani-dex-install] [--timeout-ms 300000]

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  process.stderr.write(`Windows install check failed: ${message}\n`);
  process.exit(1);
}

if (process.platform !== "win32")
  fail(`this check installs a Windows installer and must run on Windows (got ${process.platform})`);

const manifestUrl = option("manifest", "https://dl.dani.danlab.dev/desktop/beta.yml");
const installDir = option("install-dir", join(process.env.RUNNER_TEMP ?? tmpdir(), "dani-dex-install"));
const timeoutMs = Number(option("timeout-ms", "300000"));

const manifest = await fetch(manifestUrl).then(async (response) => {
  if (!response.ok) fail(`${manifestUrl} answered ${String(response.status)}`);
  return await response.text();
});

const field = (name) => manifest.match(new RegExp(`^\\s*${name}:\\s*'?([^'\\n]+)'?$`, "mu"))?.[1]?.trim();
const version = field("version");
if (!version) fail(`no version in ${manifestUrl}`);
const fileEntry = manifest.match(/files:\s*\n\s*-\s*url:\s*(\S+)\s*\n\s*sha512:\s*(\S+)\s*\n\s*size:\s*(\d+)/u);
if (!fileEntry) fail(`no file entry in ${manifestUrl}`);
const [, fileName, expectedSha512, expectedSize] = fileEntry;
const fileUrl = new URL(fileName, manifestUrl).toString();

const workDirectory = mkdtempSync(join(tmpdir(), "dani-dex-install-check-"));
const installerPath = join(workDirectory, fileName);

const response = await fetch(fileUrl);
if (!response.ok) fail(`${fileUrl} answered ${String(response.status)}`);
const bytes = Buffer.from(await response.arrayBuffer());
writeFileSync(installerPath, bytes);

if (String(bytes.byteLength) !== expectedSize) {
  fail(`${fileName} is ${String(bytes.byteLength)} bytes; ${manifestUrl} says ${expectedSize}`);
}
const digest = createHash("sha512").update(bytes).digest("base64");
if (digest !== expectedSha512) fail(`${fileName} sha512 is ${digest}; ${manifestUrl} says ${expectedSha512}`);
process.stdout.write(`Downloaded ${fileName}: ${expectedSize} bytes, sha512 matches ${manifestUrl}.\n`);

// NSIS silent install. /D is the install directory and must be the last argument, unquoted.
rmSync(installDir, { recursive: true, force: true });
const installer = spawn(installerPath, ["/S", `/D=${installDir}`], { stdio: "inherit" });
const exitCode = await new Promise((resolve) => installer.once("exit", (code) => resolve(code)));
if (exitCode !== 0) fail(`the installer exited ${String(exitCode)}`);

const installedExecutable = join(installDir, "dani-dex.exe");
const deadline = Date.now() + timeoutMs;
while (!existsSync(installedExecutable)) {
  if (Date.now() > deadline) fail(`the installer exited but ${installedExecutable} never appeared`);
  await delay(1000);
}
if (!existsSync(join(installDir, "Uninstall dani-dex.exe"))) {
  fail(`${installDir} has dani-dex.exe but no uninstaller, so it is not an installed copy`);
}
process.stdout.write(`Installed ${version} to ${installDir}.\n`);

const firstPaint = spawn(
  process.execPath,
  [join(import.meta.dirname, "verify-first-paint.mjs"), "--executable", installedExecutable],
  { stdio: "inherit" },
);
const paintExit = await new Promise((resolve) => firstPaint.once("exit", (code) => resolve(code)));
if (paintExit !== 0) fail(`the installed app did not paint (first-paint check exited ${String(paintExit)})`);

process.stdout.write(`The installed ${version} at ${installedExecutable} launched and painted.\n`);
