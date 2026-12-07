import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { parse as parseYaml } from "yaml";
import { runCauseEffect } from "../src/backend/effect-boundary";
import { DANI_MODEL_ROUTES, daniHermesLayout } from "../src/backend/hermes-models";
import { decodeModelListResponse, isRecord } from "../src/backend/protocol";
import { NO_PROVIDER_CREDENTIALS, requireProviderDriver } from "../src/backend/provider-drivers";
import { HermesInstaller } from "../src/main/hermes-installer";
import { runTurn, startThread, stopClients } from "./provider-fakes/host";

const REPLY = "DANI_HERMES_E2E_OK";
const root = process.argv[2] ?? (await mkdtemp(join(tmpdir(), "dani-hermes-install-e2e-")));
const layout = daniHermesLayout(root);

function report(line: string): void {
  process.stdout.write(`${line}\n`);
}

function windowsUserPath(): string {
  return execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", "[Environment]::GetEnvironmentVariable('Path', 'User')"],
    { encoding: "utf8" },
  ).trim();
}

const userPathBefore = process.platform === "win32" ? windowsUserPath() : null;
const localBinHermes = join(homedir(), ".local", "bin", "hermes");
const localBinBefore = existsSync(localBinHermes);
const userConfig = join(homedir(), ".hermes", "config.yaml");
const userConfigBefore = existsSync(userConfig) ? await readFile(userConfig, "utf8") : null;

const driver = requireProviderDriver("dani");
const installer: HermesInstaller = new HermesInstaller({
  downloadRoot: join(root, ".downloads"),
  runtimeRoot: root,
  refreshProvider: () =>
    driver.resolveCli({ bundledExecutable: layout.launcher }).pipe(
      Effect.match({
        onFailure: () => installer.setProvider({ id: "dani", state: "not-installed", version: null, message: null }),
        onSuccess: (cli) =>
          installer.setProvider({ id: "dani", state: "available", version: cli.version, message: null }),
      }),
    ),
});
installer.setProvider({ id: "dani", state: "not-installed", version: null, message: null });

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
await runCauseEffect(installer.install());
await done;
await runCauseEffect(installer.stop());
report(`install took ${Math.round((Date.now() - started) / 1000)} s`);
assert.equal(installer.status()?.phase, "ready", `install failed: ${JSON.stringify(installer.status())}`);
assert.ok(existsSync(layout.launcher) || existsSync(layout.launcher.replace(/\.exe$/u, ".cmd")), "no launcher");

if (userPathBefore !== null) assert.equal(windowsUserPath(), userPathBefore, "the install changed the user PATH");
else assert.equal(existsSync(localBinHermes), localBinBefore, "the install wrote ~/.local/bin/hermes");
const daniConfig = parseYaml(await readFile(join(layout.home, "config.yaml"), "utf8"));
assert.ok(isRecord(daniConfig) && isRecord(daniConfig.cli) && daniConfig.cli.expose_on_path === false);

const cli = await runCauseEffect(driver.resolveCli({ bundledExecutable: layout.launcher }));
report(`resolved: ${cli.executable} ${cli.version}`);
const client = driver.createClient(cli, 180_000, NO_PROVIDER_CREDENTIALS);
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
