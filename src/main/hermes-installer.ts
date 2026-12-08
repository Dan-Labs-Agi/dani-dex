import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AgentProviderStatus, ProviderRuntimeStatus } from "@openbot/contracts/ipc";
import { isBoolean, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { sourceText } from "@openbot/i18n/source";
import { createOpenBotLogger, redactText, toLogValue } from "@openbot/logging";
import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { app } from "electron";
import { resolveHermesCli } from "../backend/cli";
import {
  DANI_MODEL_ROUTES,
  type DaniHermesLayout,
  daniHermesLayout,
  writeDaniHermesConfig,
} from "../backend/hermes-models";
import { ProviderRuntimeFailure, runtimeIO, runtimeSync } from "./provider-runtime-effects";
import { readLimitedBody } from "./provider-runtime-releases";

const logger = createOpenBotLogger("hermes-installer");

const HERMES_VERSION = "0.22.7";
const HERMES_COMMIT = "b200f5bc60e31588ba2cb60e288029c4a54ba5fa";
function daniCoreSourceDir(): string | null {
  const dir = join(app.getAppPath(), "harness", "dani-core");
  return existsSync(join(dir, "dani_core")) ? dir : null;
}

function bundledInstallerScript(platform: NodeJS.Platform): string | null {
  const dir = daniCoreSourceDir();
  if (!dir) return null;
  const script = join(dir, "scripts", platform === "win32" ? "install.ps1" : "install.sh");
  return existsSync(script) ? script : null;
}

const HERMES_SCRIPTS = `https://raw.githubusercontent.com/NousResearch/hermes-agent/${HERMES_COMMIT}/scripts`;

const HERMES_INSTALLERS = {
  posix: {
    url: `${HERMES_SCRIPTS}/install.sh`,
    sha256: "abf338605dae6dd28d101673ac6aed7995c955745db46d47676bc591a7957209",
    file: `hermes-install-${HERMES_VERSION}.sh`,
  },
  windows: {
    url: `${HERMES_SCRIPTS}/install.ps1`,
    sha256: "44bb5b021498c0bba95f77ac30b6c4676f3ffb7aa92ea48c731cd0940e941cdc",
    file: `hermes-install-${HERMES_VERSION}.ps1`,
  },
} as const;

const INSTALL_COMPLETE_MARKER = ".hermes-bootstrap-complete";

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
const OUTPUT_LIMIT = 64 * 1024;
const LOGGED_OUTPUT = 2_000;
const EXIT_PIPE_WAIT_MS = 2_000;

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface HermesInstallerOptions {
  downloadRoot: string;
  runtimeRoot: string;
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
  readonly #layout: DaniHermesLayout;
  readonly #refreshProvider: () => Effect.Effect<unknown, unknown>;
  readonly #platform: NodeJS.Platform;
  readonly #fetch: Fetch;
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
    this.#layout = daniHermesLayout(options.runtimeRoot, this.#platform);
    this.#fetch = options.fetchImpl ?? fetch;
  }

  #supported(): boolean {
    return this.#platform === "darwin" || this.#platform === "linux" || this.#platform === "win32";
  }

  #installed(): boolean {
    return existsSync(join(this.#layout.installDir, INSTALL_COMPLETE_MARKER));
  }

  launcher(): string | null {
    return this.#supported() ? this.#layout.launcher : null;
  }

  status(): ProviderRuntimeStatus | undefined {
    if (!this.#supported()) return undefined;
    if (this.#run) return { ...this.#run };
    const provider = this.#provider;
    if (!provider || provider.off) return undefined;
    if (this.#installed()) return { phase: "ready", progress: 100, message: null, version: provider.version ?? null };
    return { ...NOT_DOWNLOADED };
  }

  setProvider(provider: AgentProviderStatus | undefined): void {
    const before = JSON.stringify(this.status());
    this.#provider = provider;
    if (this.#run?.phase === "download-error" && this.#installed()) this.#run = null;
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
      if (this.#task) return;
      if (this.#installed()) return;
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
      Effect.andThen(Effect.exit(resolveHermesCli({ bundledExecutable: this.#layout.launcher, managedOnly: true }))),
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
      const script = yield* this.#saveInstaller();
      const route = DANI_MODEL_ROUTES[0];
      if (route && !writeDaniHermesConfig(this.#layout.home, route))
        return yield* new ProviderRuntimeFailure({
          cause: new Error(sourceText("error.provider.hermesInstallFailed")),
        });
      let progress = 0;
      for (const [stage, share] of STAGES) {
        const run = runStage(this.#platform, script, stage, this.#layout);
        yield* stage === "products" && this.#platform === "win32"
          ? run.pipe(Effect.ensuring(removeFromWindowsUserPath(join(this.#layout.home, "bin"))))
          : run;
        progress += share;
        this.#set({ phase: "downloading", progress, message: null, version: null });
      }
    });
  }

  #saveInstaller(): Effect.Effect<string, ProviderRuntimeFailure> {
    return Effect.gen({ self: this }, function* (): Effect.fn.Return<string, ProviderRuntimeFailure> {
      const failed = new ProviderRuntimeFailure({ cause: new Error(sourceText("error.provider.hermesInstallFailed")) });
      const installer = this.#platform === "win32" ? HERMES_INSTALLERS.windows : HERMES_INSTALLERS.posix;
      const bundled = bundledInstallerScript(this.#platform);
      if (bundled) {
        const script = yield* runtimeIO(async () => await readFile(bundled)).pipe(Effect.mapError(() => failed));
        const staged = join(this.#downloadRoot, installer.file);
        yield* runtimeIO(async () => {
          await mkdir(this.#downloadRoot, { recursive: true });
          await writeFile(staged, script, { mode: 0o700 });
        });
        return staged;
      }
      const response = yield* runtimeIO((signal) =>
        this.#fetch(installer.url, {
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
      if (!body || digest !== installer.sha256) {
        logger.warn("The Hermes installer does not match its pinned hash.", { digest });
        return yield* failed;
      }
      const file = join(this.#downloadRoot, installer.file);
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

function stageCommand(
  platform: NodeJS.Platform,
  script: string,
  stage: Stage,
  layout: DaniHermesLayout,
  vendored: boolean,
) {
  if (platform === "win32")
    return {
      command: "powershell.exe",
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        script,
        "-Stage",
        stage,
        "-Json",
        "-Commit",
        HERMES_COMMIT,
        vendored ? "-DaniHome" : "-HermesHome",
        layout.home,
        "-InstallDir",
        layout.installDir,
        "-NonInteractive",
      ],
    };
  return {
    command: "bash",
    args: [
      script,
      "--stage",
      stage,
      "--json",
      "--commit",
      HERMES_COMMIT,
      vendored ? "--dani-core-home" : "--hermes-home",
      layout.home,
      "--dir",
      layout.installDir,
      "--non-interactive",
    ],
  };
}

function stopTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) return;
  try {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-child.pid, signal);
  } catch {}
}

const WINDOWS_PATH_REMOVAL =
  "$b = $env:DANI_HERMES_BIN.TrimEnd([char]92); $p = [Environment]::GetEnvironmentVariable('Path', 'User'); " +
  "if ($p) { $n = (@($p -split ';' | Where-Object { $_ -and $_.TrimEnd([char]92) -ne $b })) -join ';'; " +
  "if ($n -ne $p) { [Environment]::SetEnvironmentVariable('Path', $n, 'User') } }";

function removeFromWindowsUserPath(binDir: string): Effect.Effect<void> {
  return runtimeIO(
    () =>
      new Promise<void>((settle) => {
        const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_PATH_REMOVAL], {
          env: { ...process.env, DANI_HERMES_BIN: binDir },
          stdio: "ignore",
          windowsHide: true,
        });
        child.once("error", () => settle());
        child.once("close", () => settle());
      }),
  ).pipe(
    Effect.catch((error) =>
      Effect.sync(() => logger.warn("dani-dex could not take Dani's Hermes off the PATH.", toLogValue(error.cause))),
    ),
  );
}

const runStage = Effect.fn("HermesInstaller.runStage")(function* (
  platform: NodeJS.Platform,
  script: string,
  stage: Stage,
  layout: DaniHermesLayout,
) {
  const closed = Deferred.makeUnsafe<number | null>();
  const output = { stdout: "", stderr: "" };
  const code = yield* Effect.acquireUseRelease(
    runtimeSync((): ChildProcess => {
      const vendored = daniCoreSourceDir() !== null;
      const { command, args } = stageCommand(platform, script, stage, layout, vendored);
      const child = spawn(command, args, {
        cwd: homedir(),
        env: {
          ...process.env,
          NO_COLOR: "1",
          HERMES_HOME: layout.home,
          ...(vendored ? { DANI_CORE_HOME: layout.home } : {}),
          ...(vendored ? { DANI_CORE_SOURCE_DIR: daniCoreSourceDir() ?? "" } : {}),
        },
        stdio: ["ignore", "pipe", "pipe"],
        detached: platform !== "win32",
        windowsHide: true,
      });
      child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
        output.stdout = keepTail(output.stdout + chunk);
      });
      child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
        output.stderr = keepTail(output.stderr + chunk);
      });
      child.once("error", (error) => {
        logger.warn("The Hermes installer did not start.", toLogValue(error));
        Deferred.doneUnsafe(closed, Effect.succeed(null));
      });
      child.once("close", (exitCode) => Deferred.doneUnsafe(closed, Effect.succeed(exitCode)));
      child.once("exit", (exitCode) => {
        setTimeout(() => Deferred.doneUnsafe(closed, Effect.succeed(exitCode)), EXIT_PIPE_WAIT_MS).unref();
      });
      return child;
    }),
    () =>
      Deferred.await(closed).pipe(
        Effect.timeoutOrElse({ duration: STAGE_TIMEOUT_MS, orElse: () => Effect.succeed("timeout" as const) }),
      ),
    (child) =>
      Effect.gen(function* () {
        if (Deferred.isDoneUnsafe(closed)) return;
        const signal = (value: NodeJS.Signals) => Effect.sync(() => stopTree(child, value));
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
  const frame = stageFrame(output.stdout, stage);
  if (code === 0 && frame?.ok) return;
  logger.warn("A Hermes installer stage failed.", {
    stage,
    code: code === null ? null : String(code),
    reason: frame?.reason ? forLog(frame.reason) : null,
    output: forLog(output.stderr || output.stdout),
  });
  return yield* new ProviderRuntimeFailure({
    cause: new Error(
      sourceText(
        stage === "prerequisites" ? "error.provider.hermesNeedsGitCurl" : "error.provider.hermesInstallFailed",
      ),
    ),
  });
});
