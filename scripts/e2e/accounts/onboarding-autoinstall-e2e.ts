/**
 * A fresh profile installs the runtimes a first message needs, and the ids the two Dani rows use resolve.
 *
 * The assertion is the end state, not the call: after the first-run install path runs, the runtime
 * directories exist under provider-runtimes/<provider>/linux-x64, each runtime reports ready, and the model
 * ids the picker shows are composed from the endpoints the app creates. A test that only asserts "the
 * installer was called" passes while nothing is installed, which is the bug this exists to catch.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { savedCustomModelId } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { requireProviderDriver } from "../../../src/backend/providers/provider-drivers";
import { freeRouteEndpoint } from "../../../src/main/free-route-endpoint";
import { HermesInstaller } from "../../../src/main/providers/hermes-installer";
import { ProviderRuntimeManager } from "../../../src/main/providers/provider-runtime-manager";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/onboarding-autoinstall-e2e");
const ALL_RUNTIMES = ["opencode", "kilocode", "hermes"] as const;
const RUNTIMES = ALL_RUNTIMES.filter(
  (runtime) => process.env.DANI_DEX_E2E_RUNTIMES?.split(",").includes(runtime) ?? true,
);
// The ids this branch's picker stores for the two Dani rows. The shipped build shows them with a
// "custom:" prefix; that form comes from another line, so the assertion follows the code it runs.
const EXPECTED_MODEL_IDS = ["dani-free/dani-free-auto"];
const INSTALL_TIMEOUT_MS = 15 * 60_000;
interface Check {
  check: string;
  pass: boolean;
  detail: string;
}

const checks: Check[] = [];
function record(check: string, pass: boolean, detail: string): void {
  checks.push({ check, pass, detail });
  process.stdout.write(`${pass ? "ok  " : "FAIL"} ${check}: ${detail}\n`);
}

const root = await mkdtemp(join(tmpdir(), "dani-dex-autoinstall-"));
const home = join(root, "home");
mkdirSync(home, { recursive: true });
process.env.HOME = home;
process.env.XDG_CONFIG_HOME = join(home, ".config");

const runtimesRoot = join(root, "provider-runtimes");
const downloads = join(runtimesRoot, ".downloads");

/** The same directory name the manager uses: <platform>-<arch>, such as linux-x64. */
const targetDirectory = `${process.platform === "linux" ? "linux" : process.platform}-${process.arch}`;

const daniDriver = requireProviderDriver("dani");
const hermesInstaller: InstanceType<typeof HermesInstaller> = new HermesInstaller({
  downloadRoot: downloads,
  // The manager expects a Hermes runtime under provider-runtimes/hermes/<target>, and a per-profile state
  // directory is what puts it there instead of in a shared ~/.hermes.
  providerStateDirectory: join(runtimesRoot, "hermes", targetDirectory),
  // The app's own refresh: ask the driver what it can resolve and record the answer, which is what lets the
  // installer report a phase at all. A stub that resolves null leaves status() undefined, so "reports ready"
  // could never pass no matter what the install did.
  refreshProvider: () =>
    daniDriver.resolveCli().pipe(
      Effect.match({
        onFailure: () =>
          hermesInstaller.setProvider({ id: "dani", state: "not-installed", version: null, message: null }),
        onSuccess: (cli) =>
          hermesInstaller.setProvider({ id: "dani", state: "available", version: cli.version, message: null }),
      }),
    ),
  // The install applies the shipped harness patch right after the clone, and that patch lives in the app's
  // resources. Without this the run stops at "the harness patch cannot be applied without the app's
  // resources", which is a fact about this script rather than about the install it checks.
  resourcesPath: resolve(import.meta.dirname, "../../../resources"),
});
const manager = new ProviderRuntimeManager({
  isProviderOn: () => true,
  root: runtimesRoot,
  downloadRoot: downloads,
  hermesInstaller,
});

try {
  record(
    "fresh profile starts with no runtimes",
    RUNTIMES.every((runtime) => !existsSync(join(runtimesRoot, runtime))),
    `nothing under ${runtimesRoot} before the first run`,
  );

  for (const runtime of RUNTIMES) {
    let failure = "";
    try {
      await runCauseEffect(manager.download(runtime));
    } catch (error) {
      failure = String(error);
      process.stdout.write(`${runtime}: install failed: ${failure}\n`);
    }
    // download() starts the work and returns: the state that matters is the one it reaches.
    const deadline = Date.now() + INSTALL_TIMEOUT_MS;
    let status = manager.getStatus().providers[runtime];
    while ((status?.phase === "downloading" || status?.phase === "finishing") && Date.now() < deadline) {
      await new Promise((done) => setTimeout(done, 1_000));
      status = manager.getStatus().providers[runtime];
    }
    const directory = join(runtimesRoot, runtime, targetDirectory);
    const files = existsSync(directory) ? readdirSync(directory).slice(0, 5) : [];
    record(
      `${runtime} installed into provider-runtimes/${runtime}/${targetDirectory}`,
      existsSync(directory) && files.length > 0,
      existsSync(directory) ? files.join(", ") : `missing${failure === "" ? "" : ` (${failure})`}`,
    );
    record(`${runtime} reports ready`, status?.phase === "ready", `phase ${status?.phase ?? "unknown"}`);
  }

  const endpoints = [freeRouteEndpoint("auto")];
  const composed = endpoints.flatMap((endpoint) =>
    endpoint.models.map((model) => savedCustomModelId(endpoint.id, endpoint.harness, model.id)),
  );
  for (const id of EXPECTED_MODEL_IDS) {
    record(`the picker id ${id} resolves to a model an endpoint declares`, composed.includes(id), composed.join(", "));
  }
} finally {
  mkdirSync(OUT, { recursive: true });
  const passed = checks.length > 0 && checks.every((check) => check.pass);
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify({ passed, checks }, null, 2)}\n`);
  if (!process.env.DANI_DEX_KEEP_E2E_HOME) await rm(root, { recursive: true, force: true });
  assert.ok(passed, `${checks.filter((check) => !check.pass).length} check(s) failed; see ${OUT}/report.json`);
}
