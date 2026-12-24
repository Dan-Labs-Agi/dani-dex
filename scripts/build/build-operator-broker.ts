import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { createDaniDexLogger } from "@dani-dex/logging";
import { OPERATOR_BROKER_FILE, verifyOperatorBroker } from "../checks/verify-operator-broker";
import { requireOperatorBrokerLicenses } from "./write-operator-broker-licenses";

const logger = createDaniDexLogger("build-operator-broker");
const root = resolve(import.meta.dirname, "../..");
const sourceRoot = join(root, "native/dani-mcp");
const targetRoot = resolve(process.env.CARGO_TARGET_DIR || join(root, ".dani-build/dani-mcp"));
const resourcesRoot = join(root, "resources");
const output = join(resourcesRoot, "operator", OPERATOR_BROKER_FILE);
const pinned = /channel = "([^"]+)"/.exec(readFileSync(join(sourceRoot, "rust-toolchain.toml"), "utf8"))?.[1];

requireOperatorBrokerLicenses(pinned);
requirePinnedRust();
const build = spawnSync("cargo", ["build", "--release", "--locked"], {
  cwd: sourceRoot,
  env: { ...process.env, CARGO_TARGET_DIR: targetRoot },
  stdio: "inherit",
});
if (build.status !== 0) {
  throw new Error(`The Autopilot broker did not build. cargo stopped with ${build.signal ?? `code ${build.status}`}.`);
}

for (const name of ["dani-mcp", "dani-mcp.exe"]) rmSync(join(resourcesRoot, "operator", name), { force: true });
mkdirSync(join(resourcesRoot, "operator"), { recursive: true });
copyFileSync(join(targetRoot, "release", OPERATOR_BROKER_FILE), output);
chmodSync(output, 0o755);
verifyOperatorBroker(resourcesRoot);
logger.info(`Built ${output}`);

function requirePinnedRust(): void {
  const cargo = spawnSync("cargo", ["--version"], { cwd: sourceRoot, encoding: "utf8" });
  if (cargo.error) {
    throw new Error(`The Autopilot broker needs Rust ${pinned}, but cargo did not start. Install https://rustup.rs.`);
  }
  if (cargo.status !== 0 || cargo.stdout.split(" ")[1] !== pinned) {
    const answer = `${cargo.stdout}${cargo.stderr}`.trim();
    throw new Error(`The Autopilot broker needs Rust ${pinned}. rustup installs it, but cargo answered: ${answer}`);
  }
}
