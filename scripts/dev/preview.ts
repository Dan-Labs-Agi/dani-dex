import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createDaniDexLogger } from "@dani-dex/logging";
import { cliSpawnTarget } from "../../src/backend/process/cli";
import { resolvePackageBin } from "../build/package-bin";
import { withoutElectronRuntimeFlags } from "../lib/electron-spawn-env";

const logger = createDaniDexLogger("preview");

const projectRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const executable = resolvePackageBin(projectRoot, "electron-vite");
const target = cliSpawnTarget(executable, ["preview", ...process.argv.slice(2)]);
const child = spawn(target.command, target.args, {
  cwd: projectRoot,
  env: { ...withoutElectronRuntimeFlags(process.env), DANI_DEX_APP_VARIANT: "preview" },
  stdio: "inherit",
  shell: false,
  windowsVerbatimArguments: target.windowsVerbatimArguments,
});

child.once("error", (error) => {
  logger.error("Could not start electron-vite preview:", error.message);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  if (signal) {
    process.exitCode = 1;
    return;
  }
  process.exitCode = code ?? 0;
});
