import { execFile } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { type CuaDriverArtifactTarget, cuaDriverSource, loadCuaDriverLock } from "./cua-driver-source";
import {
  type DeferredArtifactFetch,
  DeferredArtifactManager,
  type DeferredArtifactManagerOptions,
} from "./deferred-artifact-manager";

const execFileAsync = promisify(execFile);

/** Where the artifacts live for one profile: beside the rest of its state, never in a shared home. */
export function deferredArtifactsRoot(userDataPath: string): string {
  return join(userDataPath, "deferred-artifacts");
}

/** tar is the one extractor this platform ships; the build uses the same command for the same archive. */
async function extractTarGz(archivePath: string, destination: string): Promise<void> {
  await execFileAsync("tar", ["-xzf", archivePath, "-C", destination, "--no-same-owner"], { encoding: "utf8" });
}

export function createDeferredArtifactManager(input: {
  userDataPath: string;
  fetchImpl?: DeferredArtifactFetch;
  /** Overridden only by a test that is not about the archive format. */
  extract?: DeferredArtifactManagerOptions["extract"];
}): DeferredArtifactManager {
  return new DeferredArtifactManager({
    root: deferredArtifactsRoot(input.userDataPath),
    ...(input.fetchImpl === undefined ? {} : { fetchImpl: input.fetchImpl }),
    extract:
      input.extract ??
      (async ({ bytes, fileName, destination }) => {
        const archivePath = join(destination, "..", `${fileName}.download`);
        await writeFile(archivePath, bytes);
        try {
          await extractTarGz(archivePath, destination);
        } finally {
          await rm(archivePath, { force: true });
        }
      }),
  });
}

/** The lock's target names are "<platform>-<arch>", which is the same spelling the build uses. */
export function cuaDriverTargetKey(platform: NodeJS.Platform, architecture: string): CuaDriverArtifactTarget | null {
  const key = `${platform}-${architecture}`;
  switch (key) {
    case "darwin-arm64":
    case "darwin-x64":
    case "linux-x64":
    case "linux-arm64":
    case "win32-x64":
      return key;
    default:
      return null;
  }
}

/**
 * Makes sure the cua-driver binary for this machine is on disk and returns the directory it is in.
 *
 * The pin is the one the build downloads from, so a runtime download and a packaged binary are the same
 * bytes with the same checksum. Throws with the manager's sentence when the download cannot be completed;
 * the caller decides what to show, the message already says what broke.
 */
export async function ensureCuaDriver(input: {
  manager: DeferredArtifactManager;
  lockPath: string;
  platform: NodeJS.Platform;
  architecture: string;
}): Promise<string> {
  const target = cuaDriverTargetKey(input.platform, input.architecture);
  if (!target) {
    throw new Error(`cua-driver is not published for ${input.platform}-${input.architecture}.`);
  }
  const lock = await loadCuaDriverLock(input.lockPath);
  return input.manager.ensure("cua-driver", cuaDriverSource(lock, target));
}

/** The directory a deferred artifact installs into, without asking the manager to install it. */
export function deferredArtifactDirectory(userDataPath: string, id: "cua-driver"): string {
  return join(deferredArtifactsRoot(userDataPath), id);
}
