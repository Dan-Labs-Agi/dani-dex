import { spawn } from "node:child_process";
import { constants, existsSync } from "node:fs";
import { access, cp, lstat, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDynamicRecord, isNumber, isString } from "@dani-dex/contracts/runtime-values";
import { createDaniDexLogger, toLogValue } from "@dani-dex/logging";
import { FuseV1Options, getCurrentFuseWire } from "@electron/fuses";
import { isMissingFileError } from "../../src/backend/files/file-errors";
import { elfSearchPaths, ORIGIN_SEARCH_PATH } from "../build/elf-search-paths";
import { verifyOperatorBroker } from "./verify-operator-broker";

const logger = createDaniDexLogger("verify-linux-package");

const launchStepLimitMs = 5 * 60_000;

const HOSTED_SCRIPTS = [
  "openbot-hosted-server",
  "openbot-hosted-env",
  "openbot-hosted-update",
  "openbot-hosted-keyring",
  "openbot",
  "openbot-boat-pre-stop",
  "openbot-server-setup",
];
const HOSTED_UNITS = [
  "openbot.service",
  "openbot-update.service",
  "openbot-update.timer",
  "openbot-update-apply.service",
  "openbot-update-request.path",
  "openbot-update-request.service",
];

const FUSE_DISABLED = 48;
const FUSE_ENABLED = 49;

if (process.platform !== "linux") {
  throw new Error("The Linux package verifier must run on Linux.");
}

const LINUX_ARCHITECTURES = {
  x64: { label: "x86-64", elfMachine: 0x3e },
  arm64: { label: "AArch64", elfMachine: 0xb7 },
} as const;
const architecture = process.arch;
if (architecture !== "x64" && architecture !== "arm64") {
  throw new Error(`The Linux package verifier does not support ${architecture}.`);
}
const target = LINUX_ARCHITECTURES[architecture];

const requireUpdateMetadata = process.argv.includes("--require-update-metadata");
const appPathArgument = process.argv.slice(2).find((argument) => !argument.startsWith("--"));
const appPath = resolve(
  appPathArgument ?? (architecture === "x64" ? "dist/linux-unpacked" : "dist/linux-arm64-unpacked"),
);
const executablePath = resolve(appPath, "dani-dex");
const resourcesPath = resolve(appPath, "resources");
const asarPath = resolve(resourcesPath, "app.asar");
const voiceRuntimePath = resolve(resourcesPath, "voice/runtime");
const voiceRuntimeLibraries = ["sherpa-onnx.node", "libsherpa-onnx-c-api.so", "libonnxruntime.so"];
const voiceSessionSettingsPath = resolve(voiceRuntimePath, "no-arena.cfg");
const voiceHostPath = resolve(resourcesPath, "app.asar.unpacked/out/main/voice-transcription-host.js");
const speechHostPath = resolve(resourcesPath, "app.asar.unpacked/out/main/voice-speech-host.js");

verifyOperatorBroker(resourcesPath);
await Promise.all([
  access(executablePath),
  access(resolve(resourcesPath, "app.asar.unpacked/node_modules/effect/package.json")),
  access(resolve(resourcesPath, "app.asar.unpacked/node_modules/effect/dist/index.js")),
  access(asarPath),
  access(resolve(resourcesPath, "managed-skills")),
  access(resolve(resourcesPath, "LICENSE")),
  access(resolve(resourcesPath, "THIRD_PARTY_NOTICES")),
  access(resolve(resourcesPath, "licenses/Electron-LICENSE")),
  access(resolve(resourcesPath, "licenses/operator-broker-LICENSES")),
  access(resolve(resourcesPath, "licenses/operator-broker-Rust-library-LICENSES.html")),
  access(resolve(appPath, "LICENSES.chromium.html")),
  access(resolve(resourcesPath, "licenses/sherpa-onnx-LICENSE")),
  access(resolve(resourcesPath, "licenses/onnxruntime-LICENSE")),
  ...voiceRuntimeLibraries.map((name) => access(resolve(voiceRuntimePath, name))),
  access(voiceSessionSettingsPath),
  access(resolve(voiceRuntimePath, "silero_vad_v5.onnx")),
  access(voiceHostPath),
  access(speechHostPath),
  ...["packages.txt", "optional-packages.txt", "openbot-hosted.apparmor", ...HOSTED_UNITS].map((file) =>
    access(resolve(resourcesPath, "hosting", file)),
  ),
  ...HOSTED_SCRIPTS.map((file) => access(resolve(resourcesPath, "hosting", file), constants.X_OK)),
  access(resolve(resourcesPath, "hosting/openbot-desktop"), constants.X_OK),
  ...[
    "openbox/openbot-rc.xml",
    "openbox/openbot-menu.xml",
    "themes/dani-dex/openbox-3/themerc",
    "openbot-logo.png",
  ].map((file) => access(resolve(resourcesPath, "hosting/desktop", file))),
  access(resolve(resourcesPath, `cua-driver/linux/${architecture}/cua-driver`)),
  access(resolve(resourcesPath, `cua-driver/linux/${architecture}/wayland-helper/winrects@cua/extension.js`)),
  access(resolve(resourcesPath, `cua-driver/linux/${architecture}/LICENSE.md`)),
]);
await Promise.all(
  ["darwin", "win32"].map((name) =>
    assertAbsent(resolve(resourcesPath, "cua-driver", name), "Only this platform's driver ships"),
  ),
);

await Promise.all(voiceRuntimeLibraries.map((name) => assertElfMachine(resolve(voiceRuntimePath, name))));
for (const name of voiceRuntimeLibraries) {
  const paths = elfSearchPaths(await readFile(resolve(voiceRuntimePath, name)));
  if (paths.some(({ value }) => value !== ORIGIN_SEARCH_PATH)) {
    throw new Error(
      `${name} must load libraries only from its own directory: ${paths.map(({ value }) => value).join(", ")}`,
    );
  }
}
await Promise.all(
  [
    "voice/model",
    "voice/parakeet-unified-en-0.6b-int8",
    "voice/bark-3.0-plus-int8",
    "voice/whisper-turbo-int8",
    "voice/cohere-transcribe-14-lang-int8",
    "voice/supertonic-3-int8",
    "voice/runtime/encoder.int8.onnx",
    "voice/runtime/turbo-encoder.int8.onnx",
    "voice/runtime/vocoder.int8.onnx",
  ].map((path) =>
    assertAbsent(resolve(resourcesPath, path), "The on-demand voice models must not be in the application"),
  ),
);
for (const [path, name] of [
  [voiceHostPath, "voice transcription"],
  [speechHostPath, "speech"],
] as const) {
  if (/from "(?!node:)/.test(await readFile(path, "utf8"))) {
    throw new Error(`The ${name} host must import nothing but node: builtins.`);
  }
}
if (architecture === "x64") {
  await Promise.all(
    ["sunshine", "web-server", "streamer", "static/stream.html"].map((name) =>
      access(resolve(resourcesPath, "remote-desktop-runtime/linux/x64", name)),
    ),
  );
  await Promise.all(
    ["darwin", "win32"].map((name) =>
      assertAbsent(resolve(resourcesPath, "remote-desktop-runtime", name), "Only this platform's runtime ships"),
    ),
  );
} else {
  await assertAbsent(
    resolve(resourcesPath, "remote-desktop-runtime"),
    "Remote desktop is not available on Linux arm64",
  );
}

await Promise.all(
  ["codex", "claude", "grok", "cloudflared"].map((name) =>
    assertAbsent(resolve(resourcesPath, name), "Runtimes must not be packaged"),
  ),
);
await assertAbsent(
  resolve(resourcesPath, `app.asar.unpacked/node_modules/@anthropic-ai/claude-agent-sdk-linux-${architecture}`),
  "The native Claude runtime must not be duplicated",
);

const packageJson = JSON.parse(await readFile("package.json", "utf8"));
if (!isDynamicRecord(packageJson)) throw new Error("package.json is not a JSON object.");
if (!isString(packageJson.version)) throw new Error("package.json version is missing.");

const packagedManifest = JSON.parse(await readAsarFile(asarPath, "package.json"));
if (!isDynamicRecord(packagedManifest)) throw new Error("The packaged package.json is not a JSON object.");
expectEqual(packagedManifest.name, "dani-dex", "packaged name");
expectEqual((await stat(resolve(appPath, "openbot"))).ino, (await stat(executablePath)).ino, "old program name");
expectEqual(packagedManifest.productName, "dani-dex", "packaged product name");
expectEqual(packagedManifest.version, packageJson.version, "packaged version");

await assertElfMachine(executablePath);

const appImages = existsSync("dist") ? await findAppImages() : [];
for (const appImage of appImages) {
  if (!appImage.startsWith(`dani-dex-${packageJson.version}-`)) {
    throw new Error(`Unexpected AppImage name: ${appImage} (expected dani-dex-${packageJson.version}-<arch>.AppImage)`);
  }
}

const updateMetadataPath = resolve(resourcesPath, "app-update.yml");
let updateMetadata: string | null = null;
try {
  updateMetadata = await readFile(updateMetadataPath, "utf8");
} catch (error) {
  if (requireUpdateMetadata) throw error;
}
if (
  updateMetadata !== null &&
  !(updateMetadata.includes("provider: generic") && updateMetadata.includes("url: https://dl.dani.danlab.dev/desktop"))
) {
  throw new Error("The packaged update provider is not the download host.");
}

const fuses = await getCurrentFuseWire(executablePath);
const expectedFuses: Array<[FuseV1Options, number]> = [
  [FuseV1Options.RunAsNode, FUSE_DISABLED],
  [FuseV1Options.EnableCookieEncryption, FUSE_ENABLED],
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable, FUSE_DISABLED],
  [FuseV1Options.EnableNodeCliInspectArguments, FUSE_DISABLED],
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, FUSE_ENABLED],
  [FuseV1Options.OnlyLoadAppFromAsar, FUSE_ENABLED],
  [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot, FUSE_DISABLED],
  [FuseV1Options.GrantFileProtocolExtraPrivileges, FUSE_DISABLED],
];
for (const [fuse, expected] of expectedFuses) {
  if (fuses[fuse] !== expected) {
    throw new Error(`Unexpected Electron fuse ${FuseV1Options[fuse]}: ${String(fuses[fuse])}`);
  }
}

await verifyLaunchOutsideRepository();

logger.info(`Verified ${appPath}`);
logger.info(
  `dani-dex ${packageJson.version} · Linux ${architecture} · manifest · voice runtime · ASAR integrity · hardened fuses · launch`,
);

function expectEqual(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) {
    throw new Error(`Unexpected ${label}: ${String(actual)} (expected ${String(expected)})`);
  }
}

async function assertElfMachine(path: string): Promise<void> {
  const file = await readFile(path);
  if (file.toString("binary", 0, 4) !== "\x7fELF") throw new Error(`${path} has no ELF header.`);
  if (file[4] !== 2) throw new Error(`Expected a 64-bit ELF file: ${path}`);
  const machine = file.readUInt16LE(18);
  if (machine !== target.elfMachine) {
    throw new Error(
      `Expected a Linux ${target.label} file, but the ELF machine type of ${path} is 0x${machine.toString(16)}.`,
    );
  }
}

async function assertAbsent(path: string, reason: string): Promise<void> {
  try {
    await access(path);
  } catch {
    return;
  }
  throw new Error(`${reason}: ${path}`);
}

async function findAppImages(): Promise<string[]> {
  return (await readdir("dist")).filter((name) => name.endsWith(".AppImage"));
}

async function readAsarFile(archive: string, name: string): Promise<string> {
  const buffer = await readFile(archive);
  const headerSize = buffer.readUInt32LE(4);
  const headerJsonLength = buffer.readUInt32LE(12);
  const header = JSON.parse(buffer.toString("utf8", 16, 16 + headerJsonLength));
  if (!isDynamicRecord(header) || !isDynamicRecord(header.files)) {
    throw new Error(`${archive} has no asar file table.`);
  }
  const entry = header.files[name];
  if (!isDynamicRecord(entry) || !isString(entry.offset) || !isNumber(entry.size)) {
    throw new Error(`${archive} does not contain ${name}.`);
  }
  const start = 8 + headerSize + Number(entry.offset);
  return buffer.toString("utf8", start, start + entry.size);
}

async function restoreSandboxHelper(copiedAppPath: string): Promise<void> {
  // `cp` drops the setuid bit and root ownership that Chromium's sandbox helper needs, and the
  // launch aborts with SIGTRAP without them. Put both back so the smoke launches the packaged
  // build with its real sandbox instead of disabling the sandbox for the check.
  const helper = join(copiedAppPath, "chrome-sandbox");
  if (!existsSync(helper)) {
    return;
  }
  for (const args of [
    ["chown", "root:root", helper],
    ["chmod", "4755", helper],
  ]) {
    await new Promise<void>((finish, fail) => {
      const child = spawn("sudo", args, { stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        stderr = `${stderr}${chunk}`.slice(-2_000);
      });
      child.once("error", fail);
      child.once("exit", (code) => {
        if (code === 0) {
          finish();
          return;
        }
        fail(
          new Error(
            `sudo ${String(args[0])} on the packaged sandbox helper failed (exit ${String(code)}): ${stderr.trim()}`,
          ),
        );
      });
    });
  }
}

async function verifyLaunchOutsideRepository(): Promise<void> {
  const copiedAppPath = await mkdtemp(join(tmpdir(), "dani-dex-package-copy-"));
  try {
    await cp(appPath, copiedAppPath, { recursive: true, verbatimSymlinks: true });
    await restoreSandboxHelper(copiedAppPath);
    await verifyLaunch(resolve(copiedAppPath, "dani-dex"));
  } finally {
    await rm(copiedAppPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

async function verifyLaunch(executable: string): Promise<void> {
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    throw new Error("The launch check needs a display. Run it under `xvfb-run -a`.");
  }
  const userDataPath = await mkdtemp(join(tmpdir(), "dani-dex-package-smoke-"));
  const child = spawn(executable, [`--user-data-dir=${userDataPath}`], {
    env: launchEnvironment(userDataPath),
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr = `${stderr}${chunk}`.slice(-4_000);
  });

  const launchExit = new Promise<never>((_, reject) => {
    child.once("exit", (code, signal) => {
      reject(
        new Error(`Packaged dani-dex exited during launch (${signal ?? `code ${String(code)}`}): ${stderr.trim()}`),
      );
    });
  });

  try {
    await waitForFirstInstance(
      launchExit,
      () => pathExists(join(userDataPath, "SingletonLock")),
      "take its lock",
      () => stderr,
    );
    await waitForFirstInstance(
      launchExit,
      () => rendererCalledMain(userDataPath),
      "load its window",
      () => stderr,
    );
    await verifySecondInstanceExits(executable, userDataPath, launchExit);
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `Packaged dani-dex exited when a second instance started (${child.signalCode ?? `code ${String(child.exitCode)}`}): ${stderr.trim()}`,
      );
    }
  } finally {
    child.kill("SIGTERM");
    await Promise.race([
      new Promise<void>((resolveExit) => child.once("exit", () => resolveExit())),
      new Promise<void>((resolveDelay) => setTimeout(resolveDelay, 5_000)),
    ]);
    child.kill("SIGKILL");
    try {
      await rm(userDataPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch (error) {
      logger.warn("Could not remove the temporary Linux profile:", toLogValue(error));
    }
  }
}

function launchEnvironment(userDataPath: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    CODEX_HOME: join(userDataPath, "codex-home"),
    CLAUDE_CONFIG_DIR: join(userDataPath, "claude-home"),
    DANI_DEX_CODEX_PATH: join(userDataPath, "missing-codex"),
    DANI_DEX_CLAUDE_PATH: join(userDataPath, "missing-claude"),
    DANI_DEX_GROK_PATH: join(userDataPath, "missing-grok"),
  };
}

async function waitForFirstInstance(
  launchExit: Promise<never>,
  reached: () => Promise<boolean>,
  step: string,
  stderr: () => string,
): Promise<void> {
  const stop = new AbortController();
  const waitForState = async () => {
    const limit = Date.now() + launchStepLimitMs;
    while (!(await reached())) {
      if (Date.now() > limit) {
        throw new Error(`Packaged dani-dex did not ${step} in 5 minutes: ${stderr().trim()}`);
      }
      await delay(200, undefined, { signal: stop.signal });
    }
  };
  try {
    await Promise.race([launchExit, waitForState()]);
  } finally {
    stop.abort();
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (isMissingFileError(error)) return false;
    throw error;
  }
}

async function rendererCalledMain(userDataPath: string): Promise<boolean> {
  try {
    return (await readFile(join(userDataPath, "logs", "trace.ndjson"), "utf8")).includes('"kind":"ipc"');
  } catch (error) {
    if (isMissingFileError(error)) return false;
    throw error;
  }
}

async function verifySecondInstanceExits(
  executable: string,
  userDataPath: string,
  launchExit: Promise<never>,
): Promise<void> {
  const second = spawn(executable, [`--user-data-dir=${userDataPath}`], {
    env: launchEnvironment(userDataPath),
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  second.stderr.setEncoding("utf8");
  second.stderr.on("data", (chunk: string) => {
    stderr = `${stderr}${chunk}`.slice(-4_000);
  });
  const stop = new AbortController();
  try {
    const result = await Promise.race([
      new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolveExit) => {
        second.once("exit", (code, signal) => resolveExit({ code, signal }));
      }),
      launchExit,
      delay(launchStepLimitMs, null, { signal: stop.signal }),
    ]);
    if (!result) {
      throw new Error(`A second dani-dex instance did not exit in 5 minutes: ${stderr.trim()}`);
    }
    if (result.code !== 0 || result.signal) {
      throw new Error(
        `A second dani-dex instance exited unexpectedly (${result.signal ?? `code ${String(result.code)}`}): ${stderr.trim()}`,
      );
    }
  } finally {
    stop.abort();
    if (second.exitCode === null && second.signalCode === null) second.kill("SIGKILL");
  }
}
