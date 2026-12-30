import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { createWriteStream } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, totalmem } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { AgentProviderStatus, ProviderRuntimeStatus } from "@openbot/contracts/ipc";
import { isBoolean, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { sourceText } from "@openbot/i18n/source";
import { createOpenBotLogger, redactText, toLogValue } from "@openbot/logging";
import { Deferred, Effect, Exit, Fiber, Result, Scope } from "effect";
import { configuredCliPath, resolveHermesCli } from "../../backend/process/cli";
import {
  HERMES_SHARED_ROOT_ENV,
  heartbeatInstallerStage,
  hermesHome,
  hermesSharedRoot,
} from "../../backend/process/process-confinement";
import { hermesIsolationPaths } from "../../backend/providers/hermes/hermes-settings";
import {
  HERMES_INSTALL_STAGES,
  readInstallRecord,
  resumePlan,
  stageAttempts,
  withStageCompleted,
} from "./hermes-install-resume";
import { ProviderRuntimeFailure, runtimeIO, runtimeSync } from "./provider-runtime-effects";
import { readLimitedBody } from "./provider-runtime-releases";

const logger = createOpenBotLogger("hermes-installer");

export const HERMES_INSTALLER = {
  version: "0.22.7",
  commit: "b200f5bc60e31588ba2cb60e288029c4a54ba5fa",
  url: "https://raw.githubusercontent.com/NousResearch/hermes-agent/b200f5bc60e31588ba2cb60e288029c4a54ba5fa/scripts/install.sh",
  sha256: "abf338605dae6dd28d101673ac6aed7995c955745db46d47676bc591a7957209",
} as const;

const STAGES = HERMES_INSTALL_STAGES;
type Stage = (typeof STAGES)[number][0];

/** Where a part-finished install records the stages it already completed. */
const INSTALL_RECORD = "install-record.json";

const DOWNLOAD_TIMEOUT_MS = 60_000;
const STAGE_TIMEOUT_MS = 20 * 60_000;
const OUTPUT_LIMIT = 64 * 1024;
/**
 * How much of a failed stage's output and of the installer's own log is kept in the warning. A build failure's
 * traceback sits at the end of install.log, and 2,000 characters cut it off, which turned one diagnosable
 * failure into a night of guessing.
 */
const LOGGED_OUTPUT = 16_000;
const EXIT_PIPE_WAIT_MS = 2_000;
/**
 * Where the stage currently running keeps its process-group id. A stage runs in its own process group, so it
 * outlives an app that is killed or restarted; the next run then builds against a tree another process is
 * still writing. The id is recorded before the stage does any work and reaped before the next one starts.
 */
const STAGE_RECORD = "install-stage.pid";

function hermesHomeDirectory(): string {
  return process.env.HERMES_HOME?.trim() || join(homedir(), ".hermes");
}

function stageRecordPath(): string {
  return join(hermesHomeDirectory(), STAGE_RECORD);
}

function recordRunningStage(pid: number | undefined): void {
  if (!pid) return;
  void mkdir(hermesHomeDirectory(), { recursive: true })
    .then(() => writeFile(stageRecordPath(), `${pid}`))
    .catch(() => undefined);
}

function forgetRunningStage(): Effect.Effect<void> {
  return Effect.promise(async () => {
    await rm(stageRecordPath(), { force: true }).catch(() => undefined);
  });
}

/**
 * Ends a stage left behind by an earlier run of the app and forgets it, so no stage ever builds against a tree
 * another process is still writing. This is a guard against that shape of failure; it is not the cause of the
 * products stage failure seen on 11 December, which was the kernel out-of-memory killer.
 */
function reapInterruptedStage(): Effect.Effect<void> {
  return Effect.promise(async () => {
    const recorded = await readFile(stageRecordPath(), "utf8").catch(() => "");
    const pid = Number.parseInt(recorded.trim(), 10);
    if (Number.isInteger(pid) && pid > 1) {
      logger.info("Ending a Hermes installer stage left running by an earlier run.", { pid });
      for (const signal of ["SIGTERM", "SIGKILL"] as const) {
        try {
          process.kill(-pid, signal);
        } catch {
          break; // The group is already gone.
        }
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }
    }
    await rm(stageRecordPath(), { force: true }).catch(() => undefined);
  });
}

const PREBUILT_DIRECTORY = "hermes-prebuilt";

/**
 * Memory a machine needs before the products stage may build without the installer's light caps. The web UI
 * build was measured at 1.39 GB in a single node process on a 1.9 GB host, before the app itself (about
 * 0.6 GB) and the system (about 0.7 GB). Below 6 GB the user with a browser open is the one whose first
 * launch ends on the failure screen.
 */
const LIGHT_BUILD_BELOW_BYTES = 6 * 1024 ** 3;

/**
 * A prebuilt product's receipt names the machine that built it: the platform, the architecture, and the
 * absolute path of every prepared input. Rewrite those for the machine installing it, so the checkout's own
 * freshness check recognises the shipped output. Anything that still does not match makes the stage build
 * as it does today, which is the whole safety property of seeding.
 */
export function rewritePrebuiltReceipt(
  text: string,
  checkoutRoot: string,
  target: string,
  platform: NodeJS.Platform,
  arch: string,
): string {
  const receipt = JSON.parse(text);
  if (!isDynamicRecord(receipt)) throw new Error("Invalid Hermes build receipt.");
  const prepared = isDynamicRecord(receipt.inputs) ? receipt.inputs.prepared : undefined;
  if (prepared != null && !Array.isArray(prepared)) throw new Error("Invalid prepared inputs in Hermes build receipt.");
  for (const entry of prepared ?? []) {
    if (!isDynamicRecord(entry) || typeof entry.path !== "string") continue;
    if (entry.path === checkoutRoot || entry.path.startsWith(`${checkoutRoot}/`))
      Object.assign(entry, { path: `${target}${entry.path.slice(checkoutRoot.length)}` });
  }
  return `${JSON.stringify({ ...receipt, platform, arch })}\n`;
}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface HermesInstallerOptions {
  downloadRoot: string;
  resourcesPath?: string;
  refreshProvider: () => Effect.Effect<unknown, unknown>;
  platform?: NodeJS.Platform;
  fetchImpl?: Fetch;
}

const NOT_DOWNLOADED: ProviderRuntimeStatus = {
  phase: "not-downloaded",
  progress: null,
  message: null,
  version: null,
};

function failedStatus(message: string): ProviderRuntimeStatus {
  return { phase: "download-error", progress: null, message, version: null };
}

export class HermesInstaller extends EventEmitter<{ status: [] }> {
  readonly #downloadRoot: string;
  readonly #refreshProvider: () => Effect.Effect<unknown, unknown>;
  readonly #platform: NodeJS.Platform;
  readonly #fetch: Fetch;
  readonly #resourcesPath: string | null;
  readonly #scope = Scope.makeUnsafe();
  #provider: AgentProviderStatus | undefined;
  #run: ProviderRuntimeStatus | null = null;
  #task: Fiber.Fiber<void> | null = null;
  #stopping = false;

  constructor(options: HermesInstallerOptions) {
    super();
    this.#downloadRoot = options.downloadRoot;
    this.#refreshProvider = options.refreshProvider;
    this.#platform = options.platform ?? process.platform;
    this.#fetch = options.fetchImpl ?? fetch;
    this.#resourcesPath = options.resourcesPath ?? process.resourcesPath ?? null;
  }

  #supported(): boolean {
    return this.#platform === "darwin" || this.#platform === "linux";
  }

  status(): ProviderRuntimeStatus | undefined {
    const installable = this.#supported() && !configuredCliPath("hermes");
    if (installable && this.#run) return { ...this.#run };
    const provider = this.#provider;
    if (!provider || provider.off) return undefined;
    if (provider.state !== "not-installed")
      return { phase: "ready", progress: 100, message: null, version: provider.version ?? null };
    return installable ? { ...NOT_DOWNLOADED } : undefined;
  }

  setProvider(provider: AgentProviderStatus | undefined): void {
    const before = JSON.stringify(this.status());
    this.#provider = provider;
    if (this.#run?.phase === "download-error" && provider?.state !== "not-installed") this.#run = null;
    if (JSON.stringify(this.status()) !== before) this.emit("status");
  }

  install(): Effect.Effect<void, ProviderRuntimeFailure> {
    return Effect.gen({ self: this }, function* (): Effect.fn.Return<void, ProviderRuntimeFailure> {
      if (!this.#supported())
        return yield* new ProviderRuntimeFailure({
          cause: new Error(sourceText("error.provider.runtimesUnsupported")),
        });
      if (this.#stopping)
        return yield* new ProviderRuntimeFailure({ cause: new Error(sourceText("error.provider.closing")) });
      if (configuredCliPath("hermes"))
        return yield* new ProviderRuntimeFailure({ cause: new Error(sourceText("error.provider.cliOverride")) });
      if (this.#task) return;
      if (this.#provider && this.#provider.state !== "not-installed") return;
      this.#set({ phase: "downloading", progress: 0, message: null, version: null });
      this.#task = yield* Effect.forkIn(this.#installAndCheck(), this.#scope);
    });
  }

  cancel(): Effect.Effect<void> {
    return Effect.suspend(() => {
      const task = this.#task;
      if (!task || this.#run?.phase !== "downloading") return Effect.void;
      return Fiber.interrupt(task).pipe(Effect.asVoid);
    });
  }

  stop(): Effect.Effect<void> {
    return Effect.suspend(() => {
      this.#stopping = true;
      return Scope.close(this.#scope, Exit.void);
    });
  }

  #set(run: ProviderRuntimeStatus | null): void {
    this.#run = run;
    this.emit("status");
  }

  #installAndCheck(): Effect.Effect<void> {
    return this.#runInstaller().pipe(
      Effect.andThen(
        Effect.sync(() => this.#set({ phase: "finishing", progress: null, message: null, version: null })),
      ),
      Effect.andThen(
        this.#refreshProvider().pipe(
          Effect.catch((error) =>
            Effect.sync(() => logger.warn("Hermes was not checked after its install.", toLogValue(error))),
          ),
        ),
      ),
      Effect.andThen(Effect.exit(resolveHermesCli())),
      Effect.andThen((found) =>
        Effect.sync(() =>
          this.#set(Exit.isSuccess(found) ? null : failedStatus(sourceText("error.provider.hermesInstallFailed"))),
        ),
      ),
      Effect.catch((error) =>
        Effect.sync(() => {
          const message = error.cause instanceof Error ? error.cause.message : null;
          const known =
            message === sourceText("error.provider.hermesNeedsGitCurl") ||
            message === sourceText("error.provider.hermesInstallFailed");
          if (!known) logger.warn("The Hermes install failed.", toLogValue(error.cause));
          this.#set(failedStatus(known && message ? message : sourceText("error.provider.hermesInstallFailed")));
        }),
      ),
      Effect.onInterrupt(() => Effect.sync(() => this.#set(null))),
      Effect.ensuring(
        Effect.sync(() => {
          this.#task = null;
        }),
      ),
    );
  }

  #runInstaller(): Effect.Effect<void, ProviderRuntimeFailure> {
    return Effect.gen({ self: this }, function* (): Effect.fn.Return<void, ProviderRuntimeFailure> {
      yield* reapInterruptedStage();
      // The hold covers the whole install, not one stage: a reload landing between two stages was the gap
      // that killed the products stage. The app's own pid is the record, so it stays live across stages and
      // the stale window covers a crash.
      recordRunningStage(process.pid);
      const heartbeat = setInterval(() => heartbeatInstallerStage(process.pid), 10_000);
      heartbeat.unref();
      logger.info("A Dani install started.", { pid: process.pid });
      // The hold is released on every exit, not only on success: an install that fails must not leave the
      // record fresh behind it, or every later provider reload would defer against an install that is gone.
      yield* Effect.gen({ self: this }, function* (): Effect.fn.Return<void, ProviderRuntimeFailure> {
        const script = yield* this.#saveInstaller();
        const recordPath = join(hermesHomeDirectory(), INSTALL_RECORD);
        const stored = yield* Effect.promise(() => readFile(recordPath, "utf8").catch(() => null));
        let record = readInstallRecord(stored, HERMES_INSTALLER.commit);
        const plan = resumePlan(record);
        let progress = plan.progress;
        if (plan.done.length > 0) {
          logger.info("A Dani install resumes where the last one stopped.", { done: plan.done, progress });
          this.#set({ phase: "downloading", progress, message: null, version: null });
        }
        for (const { stage, share } of plan.todo) {
          if (stage === "products") yield* this.#seedPrebuiltProducts();
          yield* runStageWithRetry(script, stage);
          record = withStageCompleted(record, stage);
          yield* Effect.promise(() =>
            writeFile(recordPath, JSON.stringify(record), { mode: 0o600 }).catch(() => undefined),
          );
          progress += share;
          this.#set({ phase: "downloading", progress, message: null, version: null });
        }
        yield* Effect.promise(() => rm(recordPath, { force: true }).catch(() => undefined));
      }).pipe(
        // The exit cause is logged, not just the release: a failed stage, a killed child and an interrupted
        // fiber all leave the same trace otherwise, which is how an install that was cancelled read as a hang.
        Effect.onExit((exit) =>
          Effect.sync(() => {
            clearInterval(heartbeat);
            logger.info("A Dani install released its hold.", {
              pid: process.pid,
              result: exit._tag,
              cause: Exit.isSuccess(exit) ? null : String(exit.cause).slice(0, 400),
            });
          }),
        ),
        Effect.ensuring(forgetRunningStage()),
      );
      yield* commitDependencyEnvironment();
    });
  }

  /**
   * Copies the prebuilt web UI and TUI into the checkout before the products stage, so that stage finds its
   * outputs current and builds nothing. A build that does not happen cannot be out-of-memory killed, and it
   * is the difference between an install that works on a small laptop and one that fails on first launch.
   * Every failure here is a warning: an install that cannot seed builds exactly as it did before.
   */
  #seedPrebuiltProducts(): Effect.Effect<void> {
    return Effect.promise(async () => {
      try {
        if (!this.#resourcesPath) return;
        const root = join(this.#resourcesPath, PREBUILT_DIRECTORY);
        const manifest = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
        if (!isDynamicRecord(manifest)) throw new Error("Invalid prebuilt Hermes manifest.");
        if (manifest.commit !== HERMES_INSTALLER.commit) {
          logger.warn("The prebuilt Hermes products are for another commit and were not used.", {
            commit: manifest.commit,
          });
          return;
        }
        if (typeof manifest.checkoutRoot !== "string" || !Array.isArray(manifest.products)) {
          throw new Error("Invalid prebuilt Hermes manifest.");
        }
        const checkout = join(hermesHomeDirectory(), "hermes-agent");
        for (const product of manifest.products) {
          if (!isDynamicRecord(product) || typeof product.from !== "string" || typeof product.to !== "string") {
            throw new Error("Invalid product in prebuilt Hermes manifest.");
          }
          const target = join(checkout, product.to);
          await cp(join(root, product.from), target, { recursive: true, force: true });
          const receipt = join(target, "hermes-build.json");
          await writeFile(
            receipt,
            rewritePrebuiltReceipt(
              await readFile(receipt, "utf8"),
              manifest.checkoutRoot,
              checkout,
              this.#platform,
              process.arch,
            ),
          );
        }
        logger.info("Seeded the prebuilt Hermes products.", { commit: manifest.commit });
      } catch (error) {
        logger.warn("The prebuilt Hermes products were not used.", toLogValue(error));
      }
    }).pipe(
      Effect.catch((error) =>
        Effect.sync(() => {
          logger.warn("The prebuilt Hermes products were not used.", toLogValue(error));
        }),
      ),
    );
  }

  #saveInstaller(): Effect.Effect<string, ProviderRuntimeFailure> {
    return Effect.gen({ self: this }, function* (): Effect.fn.Return<string, ProviderRuntimeFailure> {
      const failed = new ProviderRuntimeFailure({ cause: new Error(sourceText("error.provider.hermesInstallFailed")) });
      const response = yield* runtimeIO((signal) =>
        this.#fetch(HERMES_INSTALLER.url, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]),
        }),
      ).pipe(
        Effect.tapError((error) =>
          Effect.sync(() => logger.warn("The Hermes installer did not download.", toLogValue(error.cause))),
        ),
        Effect.mapError(() => failed),
      );
      if (!response.ok) {
        logger.warn("The Hermes installer did not download.", { status: response.status });
        yield* runtimeIO(async () => await response.body?.cancel()).pipe(Effect.ignore);
        return yield* failed;
      }
      const body = yield* readLimitedBody(response, sourceText("error.provider.hermesInstallFailed"));
      const digest = body ? createHash("sha256").update(body).digest("hex") : null;
      if (!body || digest !== HERMES_INSTALLER.sha256) {
        logger.warn("The Hermes installer does not match its pinned hash.", { digest });
        return yield* failed;
      }
      const file = join(this.#downloadRoot, `hermes-install-${HERMES_INSTALLER.version}.sh`);
      yield* runtimeIO(async () => {
        await mkdir(this.#downloadRoot, { recursive: true });
        await writeFile(file, body, { mode: 0o700 });
      });
      return file;
    });
  }
}

function stageFrame(stdout: string, stage: Stage): { ok: boolean; reason: string | null } | null {
  for (const line of stdout.trim().split("\n").reverse()) {
    let frame: unknown;
    try {
      frame = JSON.parse(line);
    } catch {
      continue; // Not the frame: a log line of the stage.
    }
    if (isDynamicRecord(frame) && frame.stage === stage && isBoolean(frame.ok))
      return { ok: frame.ok, reason: isString(frame.reason) ? frame.reason : null };
  }
  return null;
}

function forLog(text: string): string {
  return redactText(text.replaceAll(homedir(), "~")).slice(-LOGGED_OUTPUT);
}

function keepTail(text: string): string {
  return text.length > OUTPUT_LIMIT ? text.slice(-OUTPUT_LIMIT) : text;
}

const GATEWAY_STOP_TIMEOUT_MS = 45_000;
const GATEWAY_EXIT_CHECKS = 40;
const GATEWAY_EXIT_CHECK_MS = 500;
const GATEWAY_TERM_CHECKS = 20;
const GATEWAY_TERM_CHECK_MS = 250;
const GATEWAY_KILL_CHECKS = 8;
const GATEWAY_COMMAND_TIMEOUT_MS = 60_000;
const GATEWAY_START_SKEW_MS = 5_000;

const execFileAsync = promisify(execFile);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runCommand(
  argv: string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv; timeout?: number },
): Promise<{ code: number; output: string }> {
  const [command, ...args] = argv;
  if (!command) return Promise.resolve({ code: 1, output: "" });
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { timeout: GATEWAY_COMMAND_TIMEOUT_MS, maxBuffer: 1024 * 1024, ...options },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
        resolve({ code, output: `${stdout ?? ""}${stderr ?? ""}` });
      },
    );
  });
}

function hermesLauncher(checkout: string): string {
  return join(checkout, ".hermes", "bin", "hermes");
}

function errorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  return typeof error.code === "string" ? error.code : null;
}

/** True while the pid is a live process this user can signal. */
function processRuns(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return errorCode(error) === "EPERM";
  }
}

/**
 * A gateway record's start time is hundredths of a second since the epoch; seconds and milliseconds are
 * accepted too, so the reading survives a format change. Null when the record cannot be judged.
 */
function startTimeMs(value: unknown): number | null {
  const raw = Number(value);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const ms = raw > 1e12 ? raw : raw > 1e11 ? raw * 10 : raw * 1000;
  return ms > Date.now() + 60_000 ? null : ms;
}

function processStartMs(): number {
  return Date.now() - process.uptime() * 1000;
}

async function gatewayRecord(home: string): Promise<{ pid: number; startedMs: number | null } | null> {
  try {
    const record = JSON.parse(await readFile(join(home, "gateway.pid"), "utf8"));
    const named = isDynamicRecord(record);
    const pid = Number(named ? record.pid : record);
    if (!Number.isInteger(pid) || pid <= 1) return null;
    return { pid, startedMs: startTimeMs(named ? record.start_time : null) };
  } catch {
    return null;
  }
}

/** The model route a running gateway was spawned with, or null when its environment cannot be read. */
async function gatewayRouteUrl(pid: number): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("/bin/ps", ["eww", "-p", String(pid)], {
      timeout: 10_000,
      maxBuffer: 1024 * 1024,
    });
    return /OPENBOT_DANI_PROXY_URL=(\S+)/u.exec(stdout)?.[1]?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * The launcher stops only a gateway its own profile bookkeeping recognises, so a daemon spawned by an
 * earlier launch can survive it. Signal the pid the pid file names instead: SIGTERM, a short grace, then
 * SIGKILL. Same user, no privileges beyond the process's own.
 */
async function signalGateway(pid: number): Promise<"terminated" | "killed" | "survived"> {
  if (!processRuns(pid)) return "terminated";
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return processRuns(pid) ? "survived" : "terminated";
  }
  for (let check = 0; check < GATEWAY_TERM_CHECKS && processRuns(pid); check += 1) await sleep(GATEWAY_TERM_CHECK_MS);
  if (!processRuns(pid)) return "terminated";
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    return processRuns(pid) ? "survived" : "killed";
  }
  for (let check = 0; check < GATEWAY_KILL_CHECKS && processRuns(pid); check += 1) await sleep(GATEWAY_TERM_CHECK_MS);
  return processRuns(pid) ? "survived" : "killed";
}

/**
 * A Hermes gateway daemon outlives the app and reads its model route once, when it is spawned. After a
 * relaunch whose route answers on another port, its turns call the old endpoint, every model call fails
 * with "Connection error" before a request is sent, and the turn sits in the provider auto-recovery
 * ladder until the stall watchdog ends it. Stop such a daemon so the next turn starts one that can reach
 * this launch's proxy.
 *
 * Its environment says which route it holds, but macOS no longer prints a process environment to ps, so
 * when that reading is unavailable the record's own start time decides: a gateway that started before
 * this launch was spawned by an earlier one and cannot know this launch's port. With neither reading the
 * daemon is left alone rather than guessed at.
 */
export async function stopGatewayOnStaleRoute(
  routeUrl: string,
  providerStateDirectory: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const paths = hermesIsolationPaths(env, providerStateDirectory);
  if (!paths) return false;
  const record = await gatewayRecord(paths.HERMES_HOME);
  if (record === null || !processRuns(record.pid)) return false;
  const pid = record.pid;
  const held = await gatewayRouteUrl(pid);
  const stale =
    held !== null
      ? held !== routeUrl
      : record.startedMs !== null && record.startedMs < processStartMs() - GATEWAY_START_SKEW_MS;
  if (!stale) return false;
  const launcher = hermesLauncher(join(paths[HERMES_SHARED_ROOT_ENV], "hermes-agent"));
  const stop = await runCommand([launcher, "gateway", "stop"], {
    cwd: paths.HERMES_HOME,
    env: { ...stageEnvironment(), ...paths },
    timeout: GATEWAY_STOP_TIMEOUT_MS,
  });
  const checks = stop.code === 0 ? GATEWAY_EXIT_CHECKS : 0;
  for (let check = 0; check < checks && processRuns(pid); check += 1) await sleep(GATEWAY_EXIT_CHECK_MS);
  let via = "launcher";
  if (processRuns(pid)) {
    const signal = await signalGateway(pid);
    via = `signal:${signal}`;
  }
  const stopped = !processRuns(pid);
  logger.info("Stopped a Hermes gateway that held another model route.", {
    routeUrl,
    held,
    pid,
    stopped,
    via,
    launcherExit: stop.code,
    launcherOutput: forLog(stop.output),
  });
  return stopped;
}

/** The installer's own caps size themselves from a cgroup limit, which a plain desktop machine does not have. */
function stageEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
  if (totalmem() < LIGHT_BUILD_BELOW_BYTES) env.HERMES_WEB_BUILD_LIGHT = "1";
  return env;
}

/**
 * The app launches Hermes from its own home and points DANI_HERMES_ROOT at the user's Hermes for the
 * checkout, so the stages above install the checkout once but leave the app's home with no committed
 * dependency environment. Every launch then fails with "no dependency environment is committed for this
 * install". Commit it here, against the home the app runs, so a fresh install starts without a repair step.
 */
const commitDependencyEnvironment = Effect.fn("HermesInstaller.commitDependencyEnvironment")(function* () {
  const privateHome = hermesHome(process.env, homedir());
  const sharedRoot = hermesSharedRoot(process.env, homedir());
  if (privateHome === sharedRoot) return;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NO_COLOR: "1",
    HERMES_HOME: privateHome,
    [HERMES_SHARED_ROOT_ENV]: sharedRoot,
    PATH: `${join(homedir(), ".local", "bin")}:${process.env.PATH ?? ""}`,
  };
  yield* Effect.promise(
    () =>
      new Promise<void>((resolve) => {
        const child = spawn("bash", ["-lc", "hermes pm repair"], { env, stdio: ["ignore", "pipe", "pipe"] });
        let output = "";
        const keep = (chunk: string) => {
          output = keepTail(output + chunk);
        };
        child.stdout?.setEncoding("utf8").on("data", keep);
        child.stderr?.setEncoding("utf8").on("data", keep);
        child.once("error", (error) => {
          logger.warn("The Dani dependency environment was not committed.", toLogValue(error));
          resolve();
        });
        child.once("close", (code) => {
          if (code === 0) logger.info("Committed the Dani dependency environment.", { home: privateHome });
          else logger.warn("The Dani dependency environment was not committed.", { code, output: forLog(output) });
          resolve();
        });
      }),
  );
});

/**
 * Runs one stage, and tries again with a growing wait when the failure is the kind a second attempt can fix.
 * A stage that reports a missing prerequisite or a config error is not retried: it would fail the same way.
 */
const runStageWithRetry = Effect.fn("HermesInstaller.runStageWithRetry")(function* (script: string, stage: Stage) {
  const { attempts, delaysMs } = stageAttempts(stage);
  for (let attempt = 1; ; attempt += 1) {
    const outcome = yield* Effect.result(runStage(script, stage));
    if (Result.isSuccess(outcome)) return;
    if (attempt >= attempts) return yield* outcome.failure;
    const delayMs = delaysMs[attempt - 1] ?? delaysMs.at(-1) ?? 0;
    logger.warn("A Dani install stage failed and is tried again.", {
      stage,
      attempt,
      attempts,
      delayMs,
    });
    yield* Effect.sleep(delayMs);
  }
});

const runStage = Effect.fn("HermesInstaller.runStage")(function* (script: string, stage: Stage) {
  const closed = Deferred.makeUnsafe<number | null>();
  const output = { stdout: "", stderr: "" };
  const code = yield* Effect.acquireUseRelease(
    runtimeSync((): ChildProcess => {
      const child = spawn(
        "bash",
        [
          script,
          "--stage",
          stage,
          "--json",
          "--commit",
          HERMES_INSTALLER.commit,
          "--non-interactive",
          "--skip-browser",
          "--skip-computer-use",
        ],
        {
          cwd: homedir(),
          env: stageEnvironment(),
          stdio: ["ignore", "pipe", "pipe"],
          detached: true,
        },
      );
      /**
       * A stage's output only lived in memory, so an install that hung left nothing to read: the app sat at
       * "Downloading Dani" and no process, no log line and no output survived to say where it stopped. Each
       * stage now writes its transcript beside the app's logs, so a hang names its own last step.
       */
      const transcript = createWriteStream(join(hermesHomeDirectory(), "logs", `stage-${stage}.log`), {
        flags: "w",
      });
      transcript.on("error", () => undefined);
      const record = (chunk: string) => {
        transcript.write(chunk);
      };
      logger.info("A Hermes installer stage started.", { stage, pid: child.pid });
      child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
        output.stdout = keepTail(output.stdout + chunk);
        record(chunk);
      });
      child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
        output.stderr = keepTail(output.stderr + chunk);
        record(chunk);
      });
      child.once("error", (error) => {
        logger.warn("The Hermes installer did not start.", toLogValue(error));
        Deferred.doneUnsafe(closed, Effect.succeed(null));
      });
      child.once("close", (exitCode) => Deferred.doneUnsafe(closed, Effect.succeed(exitCode)));
      child.once("exit", (exitCode) => {
        setTimeout(() => Deferred.doneUnsafe(closed, Effect.succeed(exitCode)), EXIT_PIPE_WAIT_MS).unref();
      });
      /**
       * A stage that dies can leave the app waiting on a close event that never arrives: the child is gone
       * from the process table while the installer sits at "Downloading Dani" for twenty minutes. Watch the
       * pid, and treat a vanished child as a finished stage so its JSON frame, or its captured output,
       * decides the result instead of the wait.
       */
      const pid = child.pid;
      if (pid) {
        const watcher = setInterval(() => {
          let alive = true;
          try {
            process.kill(pid, 0);
          } catch {
            alive = false;
          }
          if (alive || Deferred.isDoneUnsafe(closed)) return;
          logger.warn("A Hermes installer stage vanished without closing.", { stage, pid });
          clearInterval(watcher);
          setTimeout(() => {
            if (!Deferred.isDoneUnsafe(closed)) Deferred.doneUnsafe(closed, Effect.succeed(null));
          }, EXIT_PIPE_WAIT_MS).unref();
        }, 2_000);
        watcher.unref();
        child.once("close", () => clearInterval(watcher));
      }
      recordRunningStage(child.pid);
      // Keep the record fresh so a provider reload sees the install as busy and defers, and so a hung
      // stage stops refreshing and its hold drops after the stale window instead of wedging every reload.
      const heartbeat = setInterval(() => heartbeatInstallerStage(child.pid), 10_000);
      heartbeat.unref();
      child.once("close", () => clearInterval(heartbeat));
      return child;
    }),
    () =>
      Deferred.await(closed).pipe(
        Effect.timeoutOrElse({ duration: STAGE_TIMEOUT_MS, orElse: () => Effect.succeed("timeout" as const) }),
      ),
    (child) =>
      Effect.gen(function* () {
        if (Deferred.isDoneUnsafe(closed)) return;
        const signal = (value: NodeJS.Signals) =>
          Effect.sync(() => {
            try {
              if (child.pid) process.kill(-child.pid, value);
            } catch {}
          });
        yield* signal("SIGTERM");
        yield* Deferred.await(closed).pipe(
          Effect.timeoutOrElse({
            duration: 2_000,
            orElse: () => signal("SIGKILL").pipe(Effect.andThen(Deferred.await(closed))),
          }),
        );
        yield* signal("SIGKILL");
      }),
  );
  yield* forgetRunningStage();
  const frame = stageFrame(output.stdout, stage);
  logger.info("A Hermes installer stage ended.", {
    stage,
    code: code === null ? null : String(code),
    ok: frame?.ok ?? null,
    reason: frame?.reason ?? null,
    transcript: join(hermesHomeDirectory(), "logs", `stage-${stage}.log`),
  });
  if (code === 0 && frame?.ok) return;
  // The installer writes install.log only in its quiet branch, and quiet_output() there is true only when
  // stdout is a terminal. The app always spawns a stage with pipes, so this file is empty on every real
  // failure: the traceback is in the captured output above, which is why LOGGED_OUTPUT is large. The read
  // stays as a bonus for a script that starts writing it, and nothing may rely on it.
  const installLog = yield* Effect.promise(() =>
    readFile(join(process.env.HERMES_HOME?.trim() || join(homedir(), ".hermes"), "logs", "install.log"), "utf8").catch(
      () => "",
    ),
  );
  logger.warn("A Hermes installer stage failed.", {
    stage,
    code: code === null ? null : String(code),
    reason: frame?.reason ? forLog(frame.reason) : null,
    output: forLog(output.stderr || output.stdout),
    installLog: forLog(installLog),
  });
  return yield* new ProviderRuntimeFailure({
    cause: new Error(
      sourceText(
        stage === "prerequisites" ? "error.provider.hermesNeedsGitCurl" : "error.provider.hermesInstallFailed",
      ),
    ),
  });
});
