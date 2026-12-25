import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  access,
  appendFile,
  chmod,
  constants,
  copyFile,
  mkdir,
  readdir,
  readFile,
  readlink,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { homedir, hostname, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { DaniDexDesktopApi, UpdateStatus } from "@dani-dex/contracts/ipc";
import { createDaniDexLogger } from "@dani-dex/logging";
import { type Browser, chromium, type Page } from "playwright-core";
import { z } from "zod";
import { RUN_MARKER_FILE } from "../../../src/main/run-marker";
import { singleInstanceOwnerPid } from "../../../src/main/single-instance-owner";
import { UPDATE_PREFERENCE_FILE } from "../../../src/main/updates/update-preference-store";
import { readStagingPercentage, readUpdateManifest } from "../../release/update-rollout";
import {
  FEED_FILES,
  type ReleaseTarget,
  readFeedAddress,
  readFeedRelease,
  verifyFeedFile,
  versionOfArtifact,
} from "./update-feed";

declare global {
  interface Window {
    daniDex: DaniDexDesktopApi;
    openbot?: DaniDexDesktopApi;
  }
}

type FeedRelease = ReturnType<typeof readFeedRelease>;

const logger = createDaniDexLogger("in-app-update-e2e");
const OUT = resolve(import.meta.dirname, "../../../.dani-build/in-app-update-e2e");
const USAGE =
  "Usage: bun scripts/e2e/releases/in-app-update-e2e.ts <macos|windows|linux|linux-arm64> [--previous-artifact=<file of an older release>]";
const ARTIFACT_OPTION = "--previous-artifact=";
const FEED_LIMIT_MS = 60_000;
const LAUNCH_LIMIT_MS = 5 * 60_000;
const UPDATE_READY_LIMIT_MS = 15 * 60_000;
const PREVIOUS_QUIT_LIMIT_MS = 6 * 60_000;
const SELF_START_LIMIT_MS = 10 * 60_000;
const QUIT_LIMIT_MS = 2 * 60_000;
const INSTALLER_LIMIT_MS = 5 * 60_000;
const DOWNLOAD_LIMIT_MS = 20 * 60_000;
const CLOSE_REPEAT_MS = 5_000;
const ANSWER_LIMIT_MS = 10_000;
const POLL_MS = 250;
const MAIN_PAGE_URL = "openbot-app://app/index.html";

function fail(message: string): never {
  throw new Error(message);
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

if (process.env.GITHUB_ACTIONS !== "true") {
  throw new Error(
    "This test installs dani-dex for this user and uses the default profile. It runs only on a GitHub Actions runner.",
  );
}
const target = process.argv[2];
if (target !== "macos" && target !== "windows" && target !== "linux" && target !== "linux-arm64")
  throw new Error(USAGE);
const releaseTarget: ReleaseTarget = target;
const expectedPlatform = { macos: "darwin", windows: "win32", linux: "linux", "linux-arm64": "linux" }[target];
if (process.platform !== expectedPlatform) throw new Error(`The ${target} test must run on ${expectedPlatform}.`);
if (target === "linux" && process.arch !== "x64") throw new Error("The linux test needs an x64 computer.");
if (target === "linux-arm64" && process.arch !== "arm64")
  throw new Error("The linux-arm64 test needs an arm64 computer.");
if (target === "windows" && process.arch !== "x64") throw new Error("The windows test needs an x64 computer.");
const givenArtifact = process.argv
  .find((argument) => argument.startsWith(ARTIFACT_OPTION))
  ?.slice(ARTIFACT_OPTION.length);
if (givenArtifact === "") throw new Error(USAGE);
const beforeStable = givenArtifact === undefined;
let previousArtifact = givenArtifact === undefined ? "" : resolve(givenArtifact);
let previousVersion =
  givenArtifact === undefined
    ? ""
    : (versionOfArtifact(basename(previousArtifact)) ??
      fail(`${basename(previousArtifact)} has no version in its name.`));
const stableFeedFile = FEED_FILES[releaseTarget];
const betaFeedFile = stableFeedFile.replace("latest", "beta");

interface PhaseResult {
  name: string;
  ms: number;
  passed: boolean;
}

interface QuitResult {
  clean: boolean;
  exitCode: number | null;
  runMarker: string | null;
}

interface SelfStart {
  runMarker: boolean;
  installedOnDisk: boolean;
  processRuns: boolean;
  startedByUpdater: boolean;
  profileLock: boolean;
}

interface Report {
  passed: boolean;
  notTested: boolean;
  track: "stable" | "beta";
  betaTrackRead?: boolean;
  selfStartedCloseRequests?: number;
  failedPhase?: string;
  target: ReleaseTarget;
  arch: string;
  previousVersion: string;
  feedVersion?: string;
  phases: PhaseResult[];
  updatePhases: { phase: UpdateStatus["phase"]; ms: number }[];
  downloadProgressSeen: boolean;
  installRequest?: "install" | "restart-now" | "by-app";
  previousQuitForUpdateSeen: boolean;
  previousExitCode?: number | null;
  selfStart?: SelfStart;
  selfStartedQuitClean?: boolean;
  installedVersion?: string;
  finalQuit?: QuitResult;
}

interface LaunchedProcess {
  child: ChildProcess;
  exited: Promise<number | null>;
  ended: () => boolean;
  stderr: () => string;
}

interface RunningApp extends LaunchedProcess {
  browser: Browser;
  page: Page;
}

interface InstalledProcess {
  pid: number;
  startedByUpdater: boolean;
  profileLock?: boolean;
}

class UpdateNotTested extends Error {}

const report: Report = {
  passed: false,
  notTested: false,
  track: beforeStable ? "beta" : "stable",
  target,
  arch: process.arch,
  previousVersion,
  phases: [],
  updatePhases: [],
  downloadProgressSeen: false,
  previousQuitForUpdateSeen: false,
};
const current: { process: LaunchedProcess | null; app: RunningApp | null } = { process: null, app: null };

const macBundle = join(homedir(), "Applications", "dani-dex.app");
const macPreviousBundle = `${macBundle}.previous`;
const macUpdateFolder = join(tmpdir(), "dani-dex-update");
const windowsFolder = join(process.env.LOCALAPPDATA ?? "", "Programs", "dani-dex");
const linuxAppImage = "/opt/dani-dex/dani-dex.AppImage";
const profile = {
  macos: join(homedir(), "Library", "Application Support", "dani-dex"),
  windows: join(process.env.APPDATA ?? "", "dani-dex"),
  linux: join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "dani-dex"),
  "linux-arm64": join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "dani-dex"),
}[target];
let macBundleInstalled = false;
let linuxAppImageInstalled = false;

function compareVersions(left: string, right: string): number {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

async function phase<T>(name: string, run: () => Promise<T>): Promise<T> {
  const started = Date.now();
  logger.info(`Phase ${name} starts.`);
  try {
    const value = await run();
    report.phases.push({ name, ms: Date.now() - started, passed: true });
    return value;
  } catch (error) {
    report.phases.push({ name, ms: Date.now() - started, passed: false });
    report.failedPhase = name;
    throw error;
  }
}

function warn(message: string): void {
  logger.warn(message);
  process.stdout.write(`::warning::${message}\n`);
}

async function waitFor<T>(
  description: string,
  limitMs: number,
  read: () => Promise<T | null | undefined>,
  exited?: Promise<unknown>,
): Promise<T> {
  let stopped = false;
  void exited?.then(() => {
    stopped = true;
  });
  const deadline = Date.now() + limitMs;
  for (;;) {
    const value = await read();
    if (value !== null && value !== undefined) return value;
    if (stopped) throw new Error(`dani-dex exited before ${description}.`);
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${description}.`);
    await sleep(POLL_MS);
  }
}

interface Feed {
  url: string;
  address: string;
  release: FeedRelease;
  stagingPercentage: number;
}

async function readFeed(file: string): Promise<Feed> {
  const address = readFeedAddress(
    await readFile(resolve(import.meta.dirname, "../../../electron-builder.yml"), "utf8"),
  );
  const url = new URL(file, address).href;
  const response = await fetch(url, { signal: AbortSignal.timeout(FEED_LIMIT_MS) }).catch((error: unknown) =>
    fail(`The download host did not give ${url}: ${errorText(error)}`),
  );
  check(response.ok, `The download host answered HTTP ${response.status} for ${url}.`);
  const source = await response.text();
  return {
    url,
    address,
    release: readFeedRelease(source, releaseTarget, process.arch),
    stagingPercentage: readStagingPercentage(readUpdateManifest(source)),
  };
}

function notTestedReason(read: Feed): string | null {
  if (compareVersions(read.release.version, previousVersion) <= 0) {
    return `${read.url} gives version ${read.release.version}, which is not newer than ${previousVersion}.`;
  }
  if (read.stagingPercentage < 100) {
    return `${read.url} gives version ${read.release.version} to ${read.stagingPercentage} % of the users only, so the previous release can refuse it.`;
  }
  return null;
}

async function downloadPrevious(stable: Feed): Promise<string> {
  const folder = join(OUT, "previous");
  await mkdir(folder, { recursive: true });
  const path = join(folder, stable.release.name);
  execFileSync(
    "curl",
    [
      "--fail",
      "--silent",
      "--show-error",
      "--location",
      "--retry",
      "3",
      "--output",
      path,
      new URL(stable.release.name, stable.address).href,
    ],
    { stdio: ["ignore", "ignore", "inherit"], timeout: DOWNLOAD_LIMIT_MS },
  );
  await verifyFeedFile(path, stable.release);
  return path;
}

async function chooseBetaTrack(): Promise<void> {
  await mkdir(profile, { recursive: true });
  await writeFile(
    join(profile, UPDATE_PREFERENCE_FILE),
    JSON.stringify({ version: 1, track: "beta", autoDownload: true }),
  );
}

async function checkBetaTrack(app: RunningApp): Promise<void> {
  const preference = await answerWithinLimit(app.page.evaluate(() => window.daniDex.update.getPreference()));
  check(
    preference?.track === "beta",
    `The previous release ${previousVersion} did not read the Beta track from ${UPDATE_PREFERENCE_FILE}, so it reads the Stable feed.`,
  );
  report.betaTrackRead = true;
}

function executablePath(): string {
  if (releaseTarget === "macos") return join(macBundle, "Contents", "MacOS", "dani-dex");
  if (releaseTarget === "windows") return join(windowsFolder, "dani-dex.exe");
  return linuxAppImage;
}

function runInstaller(file: string, args: string): Promise<number> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(file, [args], { windowsVerbatimArguments: true, stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${basename(file)} ${args} did not exit; it probably shows a dialog.`));
    }, INSTALLER_LIMIT_MS);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolvePromise(code ?? -1);
    });
  });
}

function macTeamIdentifier(): string | null {
  const result = spawnSync("/usr/bin/codesign", ["-dv", "--verbose=2", macBundle], { encoding: "utf8" });
  const team = /TeamIdentifier=(\S+)/u.exec(`${result.stdout}${result.stderr}`)?.[1];
  return team && team !== "not" ? team : null;
}

async function installPrevious(): Promise<void> {
  check(!existsSync(profile), `${profile} already exists. Use a computer with no dani-dex profile.`);
  if (releaseTarget === "macos") {
    check(
      !existsSync(macBundle) && !existsSync(macPreviousBundle),
      `${macBundle} already exists. Use a computer with no dani-dex.`,
    );
    await mkdir(join(homedir(), "Applications"), { recursive: true });
    macBundleInstalled = true;
    execFileSync("ditto", ["-x", "-k", previousArtifact, join(homedir(), "Applications")], {
      stdio: ["ignore", "ignore", "inherit"],
    });
    check(existsSync(executablePath()), `${basename(previousArtifact)} did not give ${macBundle}.`);
    const team = macTeamIdentifier();
    check(
      team === null,
      `The previous release has the signing team ${team}, so it does not use its own install.sh updater. This test is for that updater only.`,
    );
    return;
  }
  if (releaseTarget === "windows") {
    check(process.env.LOCALAPPDATA && process.env.APPDATA, "LOCALAPPDATA or APPDATA is not set.");
    check(!existsSync(executablePath()), `${windowsFolder} already has dani-dex. Use a computer with no dani-dex.`);
    const exitCode = await runInstaller(previousArtifact, "/S");
    check(exitCode === 0, `The installer of the previous release exited with code ${exitCode}.`);
    check(existsSync(executablePath()), "The installer of the previous release did not install dani-dex.exe.");
    return;
  }
  await access("/opt/dani-dex", constants.W_OK).catch(() =>
    fail("/opt/dani-dex must exist and be writable, with the AppArmor profile installed."),
  );
  check(!existsSync(linuxAppImage), `${linuxAppImage} already exists. Use a computer with no dani-dex there.`);
  linuxAppImageInstalled = true;
  await copyFile(previousArtifact, linuxAppImage);
  await chmod(linuxAppImage, 0o755);
}

function answerWithinLimit<T>(answer: Promise<T>): Promise<T | null> {
  return Promise.race([answer.catch(() => null), sleep(ANSWER_LIMIT_MS, null, { ref: false })]);
}

function freePort(): Promise<number> {
  return new Promise((resolvePromise, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address !== null && typeof address === "object") resolvePromise(address.port);
        else reject(new Error("The system gave no free port for DevTools."));
      });
    });
  });
}

async function launch(): Promise<RunningApp> {
  const port = await freePort();
  const args = [`--remote-debugging-port=${port}`];
  if (releaseTarget === "macos") args.push("--use-mock-keychain");
  const child = spawn(executablePath(), args, {
    stdio: ["ignore", "ignore", "pipe"],
    detached: process.platform !== "win32",
    windowsHide: true,
  });
  let stderr = "";
  let ended = false;
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => {
    stderr = `${stderr}${chunk}`.slice(-8_000);
  });
  const exited = new Promise<number | null>((resolvePromise) => {
    child.once("exit", (code) => {
      ended = true;
      resolvePromise(code);
    });
    child.once("error", () => {
      ended = true;
      resolvePromise(null);
    });
  });
  const launched = { child, exited, ended: () => ended, stderr: () => stderr };
  current.process = launched;

  let targets: string[] = [];
  await waitFor(
    "the main window target",
    LAUNCH_LIMIT_MS,
    async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
          signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
        });
        const entries = z.array(z.object({ type: z.string(), url: z.string() })).parse(await response.json());
        targets = entries.map((entry) => `${entry.type} ${entry.url}`);
        return entries.some((entry) => entry.url.startsWith(MAIN_PAGE_URL)) ? true : null;
      } catch (error) {
        targets = [`no answer from port ${port}: ${errorText(error)}`];
        return null;
      }
    },
    exited,
  ).catch((error: unknown) => fail(`${errorText(error)} DevTools targets: ${targets.join("; ") || "none"}.`));
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = await waitFor(
    "the main window",
    LAUNCH_LIMIT_MS,
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith(MAIN_PAGE_URL)),
    exited,
  );
  await waitFor(
    "main to answer the window",
    LAUNCH_LIMIT_MS,
    async () =>
      answerWithinLimit(
        page.evaluate(async () => {
          if (typeof window.daniDex === "undefined" && window.openbot) window.daniDex = window.openbot;
          if (typeof window.daniDex === "undefined") return null;
          await window.daniDex.getAppInfo();
          return true;
        }),
      ),
    exited,
  );
  const app = { ...launched, browser, page };
  current.app = app;
  return app;
}

async function readAppVersion(page: Page): Promise<string> {
  return (await page.evaluate(() => window.daniDex.getAppInfo())).version;
}

const runMarkerFile = z.object({
  appVersion: z.string(),
  startedAt: z.number(),
  state: z.string(),
  quitReason: z.string().nullable(),
});

async function readRunMarker(): Promise<z.infer<typeof runMarkerFile> | null> {
  try {
    const marker = runMarkerFile.parse(JSON.parse(await readFile(join(profile, RUN_MARKER_FILE), "utf8")));
    if (marker.appVersion === previousVersion && marker.quitReason === "update") {
      report.previousQuitForUpdateSeen = true;
    }
    return marker;
  } catch {
    return null;
  }
}

async function startPrevious(): Promise<RunningApp> {
  const app = await launch();
  const version = await readAppVersion(app.page);
  check(version === previousVersion, `The previous release reports version ${version}, not ${previousVersion}.`);
  const marker = await readRunMarker();
  check(
    marker?.appVersion === previousVersion && marker.state === "running",
    `The previous release did not write its run marker in ${profile}, so its default profile is in a different folder.`,
  );
  return app;
}

function readStatus(page: Page): Promise<UpdateStatus | null> {
  return answerWithinLimit(page.evaluate(() => window.daniDex.update.getStatus()));
}

async function waitForDownloadedUpdate(app: RunningApp, version: string): Promise<"ready" | "installing"> {
  const started = Date.now();
  let last: UpdateStatus["phase"] | null = null;
  let checkAsked = false;
  let checkRetries = 0;
  let checkedAtBeforeRequest: string | null = null;
  return waitFor<"ready" | "installing">(
    `the previous release to download version ${version}`,
    UPDATE_READY_LIMIT_MS,
    async () => {
      if (app.ended()) {
        check(
          last === "ready" || last === "installing",
          `The previous release exited in the update phase ${last ?? "unknown"}, before version ${version} was ready.`,
        );
        return "installing";
      }
      const status = await readStatus(app.page);
      if (!status) return null;
      if (status.phase !== last) {
        last = status.phase;
        report.updatePhases.push({ phase: status.phase, ms: Date.now() - started });
        logger.info(`The previous release is in the update phase ${status.phase}.`);
      }
      if (status.phase === "downloading" && status.progress !== null && status.progress > 0 && status.progress < 100) {
        report.downloadProgressSeen = true;
      }
      if (status.phase === "unsupported") fail("The previous release says that this install cannot update itself.");
      if (status.phase === "error" && status.errorCode === "check_failed" && checkRetries < 2) {
        checkRetries += 1;
        checkAsked = true;
        checkedAtBeforeRequest = status.checkedAt;
        warn(
          `The previous release could not read the feed (${status.message ?? "no message"}). The test asks for check ${checkRetries + 1}.`,
        );
        void app.page.evaluate(() => window.daniDex.update.check()).catch(() => undefined);
        return null;
      }
      if (status.phase === "error") {
        fail(
          `The previous release reports the update error ${status.errorCode ?? "unknown"}: ${status.message ?? "no message"}`,
        );
      }
      if (status.phase === "installing") return "installing";
      if (status.phase === "ready") {
        check(
          status.availableVersion === version,
          `The previous release downloaded version ${status.availableVersion}, not ${version}.`,
        );
        return "ready";
      }
      if (status.phase === "up-to-date" && checkAsked && status.checkedAt !== checkedAtBeforeRequest) {
        fail(
          `The previous release read the feed and says that ${status.currentVersion} is up to date${status.stagedVersion ? ` (version ${status.stagedVersion} is in a staged rollout)` : ""}.`,
        );
      }
      if ((status.phase === "idle" || status.phase === "up-to-date") && !checkAsked) {
        checkAsked = true;
        checkedAtBeforeRequest = status.checkedAt;
        void app.page.evaluate(() => window.daniDex.update.check()).catch(() => undefined);
      }
      return null;
    },
  ).catch((error: unknown) => fail(`${errorText(error)} Last update phase: ${last ?? "none"}.`));
}

async function installAndWaitForQuit(app: RunningApp, ask: boolean): Promise<void> {
  let refusal: string | null = null;
  let forced = false;
  report.installRequest = ask ? "install" : "by-app";
  if (ask) {
    void app.page
      .evaluate(() => window.daniDex.update.install())
      .catch((error: unknown) => {
        refusal = errorText(error);
      });
  } else warn("The previous release started the install by itself, without a request from the test.");
  await waitFor("the previous release to quit for the install", PREVIOUS_QUIT_LIMIT_MS, async () => {
    if (app.ended()) return true;
    await readRunMarker();
    const status = await readStatus(app.page);
    if (!status) return null;
    if (status.phase === "error") {
      fail(
        `The previous release could not install the update (${status.errorCode ?? "unknown"}): ${status.message ?? "no message"}`,
      );
    }
    if (status.idleRestart?.error) {
      fail(`The previous release could not restart for the update: ${status.idleRestart.error}`);
    }
    if (status.phase !== "ready") return null;
    if (status.idleRestart && status.idleRestart.waitingFor.length > 0 && !forced) {
      forced = true;
      report.installRequest = "restart-now";
      warn(
        `The previous release waits for ${status.idleRestart.waitingFor.join(", ")} before it installs. The test asks for the restart now.`,
      );
      void app.page.evaluate(() => window.daniDex.update.restartNow()).catch(() => undefined);
    }
    if (!status.idleRestart && refusal) fail(`The previous release refused the install request: ${refusal}`);
    return null;
  });
  report.previousExitCode = await app.exited;
  await app.browser.close().catch(() => undefined);
  app.child.stderr?.destroy();
  current.app = null;
  current.process = null;
  await readRunMarker();
}

function powerShellLiteral(value: string): string {
  return value.replaceAll("'", "''");
}

function runWindowsPowerShell(command: string): string {
  const environment = { ...process.env };
  delete environment.PSModulePath;
  return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
    encoding: "utf8",
    env: environment,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

const windowsProcess = z.object({
  pid: z.number(),
  path: z.string().nullable(),
  main: z.boolean(),
  updated: z.boolean(),
});

function windowsProcessNames(): string {
  try {
    return (
      windowsProcesses()
        .map((entry) => `${entry.pid} ${entry.path ?? "unknown path"}`)
        .join("; ") || "none"
    );
  } catch (error) {
    return `not readable (${errorText(error)})`;
  }
}

function windowsProcesses(): z.infer<typeof windowsProcess>[] {
  return runWindowsPowerShell(
    "Get-CimInstance Win32_Process | Where-Object { $_.Name -like '*dani-dex*' } | ForEach-Object { [pscustomobject]@{ pid = $_.ProcessId; path = $_.ExecutablePath; main = $_.CommandLine -notmatch '--type='; updated = $_.CommandLine -match '--updated' } | ConvertTo-Json -Compress }",
  )
    .split(/\r?\n/u)
    .filter((line) => line.trim() !== "")
    .map((line) => windowsProcess.parse(JSON.parse(line)));
}

function updateInstallerPids(release: FeedRelease): number[] {
  const installer = release.name.toLowerCase();
  return windowsProcesses()
    .filter((entry) => entry.path?.toLowerCase().endsWith(installer))
    .map((entry) => entry.pid);
}

async function findInstalledProcess(): Promise<InstalledProcess | null> {
  if (releaseTarget === "windows") {
    const executable = executablePath().toLowerCase();
    const main = windowsProcesses().find((entry) => entry.main && entry.path?.toLowerCase() === executable);
    return main ? { pid: main.pid, startedByUpdater: main.updated } : null;
  }
  const pid = singleInstanceOwnerPid(profile);
  if (releaseTarget !== "macos") {
    const owner = pid === null ? null : await readLinuxProcess(pid);
    const main = owner && isLinuxMainProcess(owner) ? owner : (await linuxMainProcesses())[0];
    return main
      ? {
          pid: main.pid,
          startedByUpdater: main.environment?.includes("APPIMAGE_SILENT_INSTALL=true") ?? false,
          profileLock: main.pid === pid,
        }
      : null;
  }
  if (pid === null) return null;
  if (releaseTarget === "macos") {
    const command = spawnSync("/bin/ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" }).stdout.trim();
    return command === executablePath()
      ? { pid, startedByUpdater: existsSync(join(macUpdateFolder, "install.sh")) }
      : null;
  }
  return null;
}

interface LinuxProcess {
  pid: number;
  parent: number;
  startTicks: number;
  state: string;
  command: string[];
  environment: string[] | null;
}

async function readLinuxProcess(pid: number): Promise<LinuxProcess | null> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => null);
  if (stat === null) return null;
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  const command = (await readFile(`/proc/${pid}/cmdline`, "utf8").catch(() => "")).split("\0").filter(Boolean);
  const environment = await readFile(`/proc/${pid}/environ`, "utf8").then(
    (text) => text.split("\0"),
    () => null,
  );
  return {
    pid,
    parent: Number(fields[1]),
    startTicks: Number(fields[19]),
    state: fields[0] ?? "",
    command,
    environment,
  };
}

function isLinuxMainProcess(entry: LinuxProcess): boolean {
  const program = (entry.command[0] ?? "").split(" ")[0] ?? "";
  return basename(program) === "dani-dex" && !entry.command.join(" ").includes(" --type=") && entry.state !== "Z";
}

async function linuxMainProcesses(): Promise<LinuxProcess[]> {
  const candidates = new Map<number, LinuxProcess>();
  for (const name of await readdir("/proc")) {
    if (!/^[1-9][0-9]*$/u.test(name)) continue;
    const entry = await readLinuxProcess(Number(name));
    if (entry && isLinuxMainProcess(entry)) candidates.set(entry.pid, entry);
  }
  return [...candidates.values()]
    .filter((entry) => !candidates.has(entry.parent))
    .sort((left, right) => right.startTicks - left.startTicks);
}

function describeLinuxProcess(entry: LinuxProcess): string {
  const appImage =
    entry.environment === null
      ? "environment not readable"
      : (entry.environment.find((value) => value.startsWith("APPIMAGE=")) ?? "no APPIMAGE value");
  return `${entry.pid} (parent ${entry.parent}, state ${entry.state}, program ${entry.command[0] ?? "unknown"}, ${entry.command.length} arguments, ${appImage})`;
}

async function describeLinuxProcesses(): Promise<string> {
  const lockTarget = await readlink(join(profile, "SingletonLock")).catch(() => null);
  const ownerPid = lockTarget === null ? null : Number(lockTarget.slice(lockTarget.lastIndexOf("-") + 1));
  const owner = ownerPid === null ? null : await readLinuxProcess(ownerPid);
  const lock =
    lockTarget === null
      ? "absent"
      : `present for ${lockTarget.startsWith(`${hostname()}-`) ? "this" : "another"} host name, owner ${owner ? describeLinuxProcess(owner) : `${ownerPid} that does not run`}`;
  const main = (await linuxMainProcesses()).map(describeLinuxProcess).join("; ") || "none";
  return `profile lock ${lock}, main processes ${main}`;
}

async function readInstalledVersion(feed: FeedRelease): Promise<string | null> {
  try {
    if (releaseTarget === "macos") {
      return execFileSync(
        "/usr/bin/plutil",
        ["-extract", "CFBundleShortVersionString", "raw", "-o", "-", join(macBundle, "Contents", "Info.plist")],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      ).trim();
    }
    if (releaseTarget === "windows") {
      const version = runWindowsPowerShell(
        `(Get-Item -LiteralPath '${powerShellLiteral(executablePath())}').VersionInfo.ProductVersion`,
      );
      return /^\d+\.\d+\.\d+/u.exec(version)?.[0] ?? null;
    }
    await verifyFeedFile(linuxAppImage, feed);
    return feed.version;
  } catch {
    return null;
  }
}

async function describeInstallState(feed: FeedRelease): Promise<string> {
  const marker = await readRunMarker();
  const running = await findInstalledProcess().catch(() => null);
  const present = (path: string) => (existsSync(path) ? "present" : "absent");
  const parts = [
    `run marker ${marker ? `${marker.appVersion} ${marker.state}` : "absent"}`,
    `installed program ${(await readInstalledVersion(feed)) ?? "absent or not the file of the feed"}`,
    `process of the installed program ${running ? running.pid : "none"}`,
  ];
  if (releaseTarget === "macos") {
    parts.push(
      `copy of the old bundle ${present(macPreviousBundle)}`,
      `downloaded ZIP ${present(join(macUpdateFolder, `update-${feed.version}.zip`))}`,
      `install.sh ${present(join(macUpdateFolder, "install.sh"))}`,
    );
  }
  if (releaseTarget === "windows") parts.push(`dani-dex processes ${windowsProcessNames()}`);
  if (releaseTarget === "linux" || releaseTarget === "linux-arm64") parts.push(await describeLinuxProcesses());
  return parts.join(", ");
}

async function waitForSelfStart(
  feed: FeedRelease,
  notBefore: number,
  previousPid: number | undefined,
): Promise<number> {
  const selfStart: SelfStart = {
    runMarker: false,
    installedOnDisk: false,
    processRuns: false,
    startedByUpdater: false,
    profileLock: false,
  };
  report.selfStart = selfStart;
  let described = false;
  const pid = await waitFor(`version ${feed.version} to start by itself`, SELF_START_LIMIT_MS, async () => {
    const marker = await readRunMarker();
    selfStart.runMarker =
      marker?.appVersion === feed.version && marker.state === "running" && marker.startedAt >= notBefore;
    if (!selfStart.runMarker) return null;
    selfStart.installedOnDisk =
      (await readInstalledVersion(feed)) === feed.version &&
      !(releaseTarget === "macos" && existsSync(macPreviousBundle));
    if (!selfStart.installedOnDisk) return null;
    const running = await findInstalledProcess();
    if (!running || running.pid === previousPid) {
      if (!described && releaseTarget !== "macos" && releaseTarget !== "windows") {
        described = true;
        logger.info(`The new version is on disk and its run marker is there. ${await describeLinuxProcesses()}.`);
      }
      return null;
    }
    selfStart.processRuns = true;
    selfStart.startedByUpdater = running.startedByUpdater;
    selfStart.profileLock = running.profileLock !== false;
    return running.pid;
  }).catch(async (error: unknown) => fail(`${errorText(error)} State: ${await describeInstallState(feed)}.`));
  logger.info(`Version ${feed.version} runs as process ${pid}. The test did not start it.`);
  if (!selfStart.profileLock) {
    warn(`The running dani-dex holds no lock on its profile. State: ${await describeInstallState(feed)}.`);
  }
  if (!selfStart.startedByUpdater) {
    if (releaseTarget === "macos") {
      fail("The previous release did not write install.sh, so its own updater did not do the install.");
    }
    if (releaseTarget === "windows") {
      fail("The running dani-dex does not have the --updated argument that the installer gives.");
    }
    warn(
      "The check did not find APPIMAGE_SILENT_INSTALL=true for the running dani-dex, so it does not know which of the two start ways of the previous release ran.",
    );
  }
  if (releaseTarget === "windows") {
    await waitFor("the installer of the update to exit", INSTALLER_LIMIT_MS, async () =>
      updateInstallerPids(feed).length > 0 ? null : true,
    );
  }
  return pid;
}

function profileIsFree(): boolean {
  return process.platform === "win32"
    ? !existsSync(join(profile, "lockfile"))
    : singleInstanceOwnerPid(profile) === null;
}

function killProcess(pid: number): void {
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill.exe", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" });
    } else process.kill(pid, "SIGKILL");
  } catch {}
}

async function stopSelfStarted(pid: number): Promise<boolean> {
  const gone = async () => ((await findInstalledProcess()) === null && profileIsFree() ? true : null);
  let requests = 0;
  let lastRequest = 0;
  const askAndCheck = async () => {
    if (await gone()) return true;
    if (requests > 0 && (process.platform !== "win32" || Date.now() - lastRequest < CLOSE_REPEAT_MS)) return null;
    requests += 1;
    lastRequest = Date.now();
    try {
      if (process.platform === "win32") execFileSync("taskkill.exe", ["/pid", String(pid)], { stdio: "ignore" });
      else process.kill(pid, "SIGTERM");
    } catch (error) {
      if (requests === 1) logger.warn(`The quit request to process ${pid} failed: ${errorText(error)}`);
    }
    return null;
  };
  const stopped = await waitFor("the self-started dani-dex to quit", QUIT_LIMIT_MS, askAndCheck).then(
    () => true,
    () => false,
  );
  report.selfStartedCloseRequests = requests;
  if (!stopped) {
    killProcess(pid);
    await waitFor("the self-started dani-dex to end after the kill", QUIT_LIMIT_MS, gone);
  }
  return stopped && (await readRunMarker())?.state === "clean";
}

function stopLeftovers(app: LaunchedProcess): void {
  const pid = app.child.pid;
  if (process.platform !== "win32" && pid) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {}
  }
  app.child.stderr?.destroy();
}

async function quit(app: RunningApp, byWindowClose: boolean): Promise<QuitResult> {
  if (byWindowClose) {
    await app.page.evaluate(() => {
      setTimeout(() => window.close(), 0);
    });
  }
  await app.browser.close().catch(() => undefined);
  if (!byWindowClose) app.child.kill("SIGTERM");
  const clean = await waitFor("dani-dex to quit and release its profile", QUIT_LIMIT_MS, async () =>
    app.ended() && profileIsFree() ? true : null,
  ).then(
    () => true,
    () => false,
  );
  if (!clean && !app.ended() && app.child.pid) killProcess(app.child.pid);
  const exitCode = await app.exited;
  current.app = null;
  current.process = null;
  stopLeftovers(app);
  return { clean, exitCode, runMarker: (await readRunMarker())?.state ?? null };
}

async function printLogTails(): Promise<void> {
  for (const name of [join("update", "update.log"), join("main", "main.log")]) {
    const text = await readFile(join(profile, "logs", name), "utf8").catch(() => null);
    if (text === null) logger.info(`${join(profile, "logs", name)} does not exist.`);
    else logger.info(`--- ${name} (last lines) ---\n${text.split("\n").slice(-80).join("\n")}`);
  }
}

async function writeJobSummary(line: string): Promise<void> {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) await appendFile(path, `${line}\n`);
}

let feed: FeedRelease | null = null;
try {
  const stable = await phase("read-feed", () => readFeed(stableFeedFile));
  const read = beforeStable ? await phase("read-beta-feed", () => readFeed(betaFeedFile)) : stable;
  const release = read.release;
  feed = release;
  report.feedVersion = release.version;
  if (beforeStable) {
    previousVersion = stable.release.version;
    report.previousVersion = previousVersion;
    previousArtifact = await phase("download-previous", () => downloadPrevious(stable));
  }
  const notTested = notTestedReason(read);
  if (notTested && !beforeStable) throw new UpdateNotTested(notTested);
  logger.info(
    `In-app update from ${previousVersion} (${basename(previousArtifact)}) to ${release.version} (${release.name}) on the default profile ${profile}, ${report.track} track.`,
  );

  await phase("install-previous", installPrevious);
  if (beforeStable) await phase("choose-beta-track", chooseBetaTrack);
  const oldApp = await phase("start-previous", startPrevious);
  if (beforeStable) await phase("read-beta-track", () => checkBetaTrack(oldApp));
  if (notTested) {
    await phase("quit-previous", () => quit(oldApp, process.platform !== "darwin"));
    throw new UpdateNotTested(notTested);
  }
  const updateStarted = Date.now();
  const downloaded = await phase("download-update", () => waitForDownloadedUpdate(oldApp, release.version));
  await phase("install-request", () => installAndWaitForQuit(oldApp, downloaded === "ready"));
  const selfStartedPid = await phase("self-start", () => waitForSelfStart(release, updateStarted, oldApp.child.pid));
  report.selfStartedQuitClean = await phase("stop-self-started", () => stopSelfStarted(selfStartedPid));
  if (!report.selfStartedQuitClean) {
    warn("The self-started dani-dex did not quit cleanly on the quit request. The report has the other results.");
  }
  const newApp = await phase("start-installed", async () => {
    const app = await launch();
    report.installedVersion = await readAppVersion(app.page);
    return app;
  });
  report.finalQuit = await phase("quit-installed", () => quit(newApp, process.platform !== "darwin"));

  check(
    report.installedVersion === release.version,
    `The installed dani-dex reports version ${report.installedVersion}, not ${release.version}.`,
  );
  check(
    report.finalQuit.clean && report.finalQuit.exitCode === 0,
    `The installed dani-dex did not quit cleanly on the quit request (exit code ${report.finalQuit.exitCode}).`,
  );
  check(
    report.finalQuit.runMarker === "clean",
    `The installed dani-dex ended before its teardown was done (run marker: ${report.finalQuit.runMarker}).`,
  );
  report.passed = true;
  const passed = `The in-app update from ${previousVersion} to ${release.version} passed on ${target} (${process.arch}).`;
  logger.info(passed);
  await writeJobSummary(passed);
} catch (error) {
  const message = errorText(error);
  if (error instanceof UpdateNotTested) {
    report.notTested = true;
    const notTested = `The in-app update was NOT tested on ${target} (${process.arch}): ${message}`;
    warn(notTested);
    await writeJobSummary(notTested);
    process.exitCode = 1;
  } else {
    logger.error(`In-app update check failed in phase ${report.failedPhase ?? "start"}: ${message}`);
    const running = current.app ?? current.process;
    if (running) logger.error(`dani-dex stderr (last lines):\n${running.stderr()}`);
    if (feed) logger.error(`State: ${await describeInstallState(feed).catch(errorText)}.`);
    await printLogTails().catch(() => undefined);
    process.exitCode = 1;
  }
} finally {
  await current.app?.browser.close().catch(() => undefined);
  const running = current.process;
  if (running) {
    if (!running.ended() && running.child.pid) killProcess(running.child.pid);
    await running.exited;
    stopLeftovers(running);
  }
  if (process.platform === "win32" && feed) {
    try {
      for (const pid of updateInstallerPids(feed)) killProcess(pid);
    } catch {}
  }
  const left = await findInstalledProcess().catch(() => null);
  if (left) {
    killProcess(left.pid);
    await waitFor("the installed dani-dex to end", QUIT_LIMIT_MS, async () =>
      (await findInstalledProcess()) === null ? true : null,
    ).catch(() => undefined);
  }
  await mkdir(OUT, { recursive: true });
  await writeFile(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  if (macBundleInstalled) await rm(macBundle, { recursive: true, force: true }).catch(() => undefined);
  if (linuxAppImageInstalled) await rm(linuxAppImage, { force: true }).catch(() => undefined);
}
