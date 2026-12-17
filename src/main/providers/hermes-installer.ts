import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { createWriteStream } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, totalmem } from "node:os";
import { join } from "node:path";
import type { AgentProviderStatus, ProviderRuntimeStatus } from "@openbot/contracts/ipc";
import { isBoolean, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { sourceText } from "@openbot/i18n/source";
import { createOpenBotLogger, redactText, toLogValue } from "@openbot/logging";
import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { configuredCliPath, resolveHermesCli } from "../../backend/process/cli";
import {
  HERMES_SHARED_ROOT_ENV,
  heartbeatInstallerStage,
  hermesHome,
  hermesSharedRoot,
} from "../../backend/process/process-confinement";
import { applyHarnessPatch, HARNESS_PATCH_DIRECTORY } from "./hermes-harness-patch";
import { ProviderRuntimeFailure, runtimeIO, runtimeSync } from "./provider-runtime-effects";
import { readLimitedBody } from "./provider-runtime-releases";

const logger = createOpenBotLogger("hermes-installer");

export const HERMES_INSTALLER = {
  version: "0.22.7",
  commit: "b200f5bc60e31588ba2cb60e288029c4a54ba5fa",
  url: "https://raw.githubusercontent.com/NousResearch/hermes-agent/b200f5bc60e31588ba2cb60e288029c4a54ba5fa/scripts/install.sh",
  sha256: "abf338605dae6dd28d101673ac6aed7995c955745db46d47676bc591a7957209",
} as const;

const STAGES = [
  ["prerequisites", 2],
  ["repository", 15],
  ["venv", 8],
  ["python-deps", 40],
  ["config", 2],
  ["products", 30],
  ["complete", 3],
] as const;
type Stage = (typeof STAGES)[number][0];

const DOWNLOAD_TIMEOUT_MS = 60_000;
const STAGE_TIMEOUT_MS = 20 * 60_000;
/**
 * How long a stage may go without writing a byte before it is called stalled. A git clone to a throttled
 * github.com wrote nothing at all, and the only thing twenty minutes of silence produced was a person
 * deciding the app was broken. Ninety seconds of no output is a failure with a readable reason.
 */
const STALL_TIMEOUT_MS = 90_000;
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

/**
 * Whether the agent should start installing itself right now. Pure so the decision can be tested
 * without a browser window, a child process or a display.
 */
export function shouldAutoInstallAgent(input: {
  supported: boolean;
  stopping: boolean;
  cliOverride: boolean;
  providerState: string | undefined;
  attempted: boolean;
  running: boolean;
}): boolean {
  if (input.attempted) return false;
  if (!input.supported || input.stopping) return false;
  if (input.cliOverride) return false;
  if (input.providerState !== "not-installed") return false;
  return !input.running;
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

  #autoInstallAttempted = false;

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
    this.#autoInstallIfMissing();
  }

  /**
   * Install the agent the moment it is known to be missing.
   *
   * The agent has to arrive on its own: a person who opens the app and finds every Dani mode greyed
   * out with "not installed" reads it as broken, and asking them to go and install it is the same
   * failure with an extra step. The stages are idempotent, so a machine that already holds a
   * checkout at the pinned commit resumes from there instead of downloading it again.
   *
   * One attempt per app run: an install that keeps failing must not become a download loop. A
   * person can still retry explicitly from the provider screen.
   */
  #autoInstallIfMissing(): void {
    const go = shouldAutoInstallAgent({
      supported: this.#supported(),
      stopping: this.#stopping,
      cliOverride: Boolean(configuredCliPath("hermes")),
      providerState: this.#provider?.state,
      attempted: this.#autoInstallAttempted,
      running: Boolean(this.#task) || this.#run?.phase === "downloading",
    });
    if (!go) {
      // Silent by design when the agent is simply ready; a missing install that never fires must not
      // be silent, so the reason is recorded once per state change.
      // Info, not debug: the app writes info and above to its logs, and a machine that never installs
      // the harness is exactly the case this trace has to explain.
      logger.info("The automatic Dani install did not start.", {
        supported: this.#supported(),
        stopping: this.#stopping,
        cliOverride: Boolean(configuredCliPath("hermes")),
        providerState: this.#provider?.state ?? null,
        attempted: this.#autoInstallAttempted,
        running: Boolean(this.#task) || this.#run?.phase === "downloading",
      });
      return;
    }
    this.#autoInstallAttempted = true;
    logger.info("Dani is missing; installing the agent without waiting to be asked.", {
      platform: this.#platform,
    });
    Effect.runFork(
      this.install().pipe(
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            logger.warn("The automatic Dani install did not finish.", {
              cause: String(cause).slice(0, 400),
            });
          }),
        ),
      ),
    );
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
        let progress = 0;
        for (const [stage, share] of STAGES) {
          if (stage === "repository") yield* this.#applyHarnessPatch();
          if (stage === "products") yield* this.#seedPrebuiltProducts();
          yield* runStage(script, stage).pipe(Effect.catch(() => runStage(script, stage)));
          progress += share;
          this.#set({ phase: "downloading", progress, message: null, version: null });
        }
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
  /**
   * Apply the shipped harness patch right after the clone and before any build stage, so no venv and
   * no per-install workspace copy is ever made from unpatched code. A patch that cannot be applied,
   * or a checkout at the wrong commit, throws and stops the install with a readable reason instead of
   * producing a build with the old behaviour.
   */
  #applyHarnessPatch(): Effect.Effect<void> {
    return Effect.promise(async () => {
      if (!this.#resourcesPath) {
        throw new Error("The harness patch cannot be applied without the app's resources.");
      }
      const checkout = join(hermesHomeDirectory(), "hermes-agent");
      const installsRoot = join(hermesHomeDirectory(), "installs");
      const entries = await readdir(installsRoot, { withFileTypes: true }).catch(() => []);
      const installRoots = entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(installsRoot, entry.name));
      const targets = installRoots.length ? installRoots : [hermesHomeDirectory()];
      for (const installRoot of targets) {
        const result = await applyHarnessPatch({
          checkout,
          installRoot,
          patchDirectory: join(this.#resourcesPath, HARNESS_PATCH_DIRECTORY),
          run: (argv, options) =>
            new Promise((resolve) => {
              execFile(argv[0]!, argv.slice(1), { cwd: options.cwd }, (error, stdout, stderr) => {
                const raw =
                  error && typeof (error as { code?: unknown }).code === "number"
                    ? (error as { code: number }).code
                    : error
                      ? 1
                      : 0;
                resolve({ code: raw, output: `${stdout ?? ""}${stderr ?? ""}` });
              });
            }),
        });
        logger.info("Applied the harness patch.", {
          installRoot,
          applied: result.applied,
          rebuiltGenerations: result.rebuiltGenerations,
          sha256: result.record.sha256,
        });
      }
    });
  }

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

const runStage = Effect.fn("HermesInstaller.runStage")(function* (script: string, stage: Stage) {
  const closed = Deferred.makeUnsafe<number | null>();
  const output = { stdout: "", stderr: "" };
  let stalled = false;
  let lastOutputAt = Date.now();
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
        lastOutputAt = Date.now();
        record(chunk);
      });
      child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
        output.stderr = keepTail(output.stderr + chunk);
        lastOutputAt = Date.now();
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
      const stall = setInterval(() => {
        if (Deferred.isDoneUnsafe(closed) || Date.now() - lastOutputAt < STALL_TIMEOUT_MS) return;
        stalled = true;
        logger.warn("A Hermes installer stage stopped producing output.", {
          stage,
          pid,
          silentMs: Date.now() - lastOutputAt,
          transcript: join(hermesHomeDirectory(), "logs", "stage-" + stage + ".log"),
        });
        Deferred.doneUnsafe(closed, Effect.succeed(null));
      }, 5_000);
      stall.unref();
      child.once("close", () => clearInterval(stall));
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
  if (stalled) {
    return yield* new ProviderRuntimeFailure({
      cause: new Error(
        "Dani's install stopped producing output for " +
          Math.round(STALL_TIMEOUT_MS / 1000) +
          " seconds during the " +
          stage +
          " stage. Its transcript is at " +
          join(hermesHomeDirectory(), "logs", "stage-" + stage + ".log") +
          ".",
      ),
    });
  }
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
