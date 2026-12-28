import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { Effect } from "effect";
import { runCauseEffect } from "../src/backend/effect-boundary";
import { decodeModelListResponse } from "../src/backend/protocol";
import { DANI_MODEL_ROUTES } from "../src/backend/providers/hermes/hermes-models";
import { NO_PROVIDER_CREDENTIALS, requireProviderDriver } from "../src/backend/providers/provider-drivers";
import { HermesInstaller } from "../src/main/providers/hermes-installer";
import { runTurn, startThread, stopClients } from "./provider-fakes/host";

const REPLY = "DANI_HERMES_E2E_OK";
assert.ok(
  process.platform === "darwin" || process.platform === "linux",
  "Dani installs Hermes on macOS and Linux only",
);
const root = resolve(process.argv[2] ?? (await mkdtemp(join(tmpdir(), "dani-hermes-install-e2e-"))));

function report(line: string): void {
  process.stdout.write(`${line}\n`);
}

const localBinHermes = join(homedir(), ".local", "bin", "hermes");
const localBinBefore = existsSync(localBinHermes);
const userConfig = join(homedir(), ".hermes", "config.yaml");
const userConfigBefore = existsSync(userConfig) ? await readFile(userConfig, "utf8") : null;

// The installer writes to the home folder, so the whole run gets a home of its own.
const sandboxHome = join(root, "home");
await mkdir(sandboxHome, { recursive: true });
process.env.HOME = sandboxHome;
for (const name of ["HERMES_HOME", "HERMES_MANAGED_DIR", "DANI_HERMES_ROOT", "DANI_DEX_HERMES_PATH"])
  delete process.env[name];
assert.equal(homedir(), sandboxHome, "the install would write to the real home folder");
const providerStateDirectory = join(root, "provider-state");

const driver = requireProviderDriver("dani");
const installer: HermesInstaller = new HermesInstaller({
  downloadRoot: join(root, ".downloads"),
  providerStateDirectory,
  resourcesPath: resolve(import.meta.dirname, "../resources"),
  refreshProvider: () =>
    driver.resolveCli().pipe(
      Effect.match({
        onFailure: () => installer.setProvider({ id: "dani", state: "not-installed", version: null, message: null }),
        onSuccess: (cli) =>
          installer.setProvider({ id: "dani", state: "available", version: cli.version, message: null }),
      }),
    ),
});
const phases: string[] = [];
const done = new Promise<void>((settle) => {
  installer.on("status", () => {
    const status = installer.status();
    const line = `${status?.phase ?? "none"}${status?.progress == null ? "" : ` ${status.progress}`}`;
    if (phases.at(-1) !== line) {
      phases.push(line);
      report(`install: ${line}`);
    }
    if (status?.phase === "ready" || status?.phase === "download-error") settle();
  });
});
const started = Date.now();
// A missing provider starts the install on its own; install() then joins that run.
installer.setProvider({ id: "dani", state: "not-installed", version: null, message: null });
await runCauseEffect(installer.install());
await done;
await runCauseEffect(installer.stop());
report(`install took ${Math.round((Date.now() - started) / 1000)} s`);
assert.equal(installer.status()?.phase, "ready", `install failed: ${JSON.stringify(installer.status())}`);
assert.equal(existsSync(localBinHermes), localBinBefore, "the install wrote the real ~/.local/bin/hermes");

const cli = await runCauseEffect(driver.resolveCli());
report(`resolved: ${cli.executable} ${cli.version}`);
assert.ok(cli.executable.startsWith(`${root}${sep}`), "another Hermes was found before the installed one");
const client = driver.createClient(cli, 180_000, { ...NO_PROVIDER_CREDENTIALS, providerStateDirectory });
try {
  client.start();
  const workspace = join(root, "workspace");
  await mkdir(workspace, { recursive: true });
  const listed = await runCauseEffect(client.request("model/list", {}, decodeModelListResponse));
  const models = listed.data.flatMap((entry) => entry.model ?? []);
  report(`models: ${models.join(", ")}`);
  const model = models.find((id) => id.endsWith(DANI_MODEL_ROUTES[0]?.model ?? "")) ?? models[0];
  assert.ok(model, "Hermes lists no model for Dani");
  const thread = await startThread(client, { cwd: workspace, model });
  const turn = await runTurn(client, thread, { model, text: `Reply with exactly ${REPLY} and nothing else.` });
  report(`turn: ${turn.status} ${turn.reply.slice(0, 200)}`);
  assert.equal(turn.error, null, "the turn has no error");
  assert.ok(turn.reply.includes(REPLY), "Dani Auto answered");
} finally {
  await stopClients([client]);
}

const userConfigAfter = existsSync(userConfig) ? await readFile(userConfig, "utf8") : null;
assert.equal(userConfigAfter, userConfigBefore, "Dani changed the user's own Hermes config");
report(`dani-hermes install e2e passed (${root})`);
