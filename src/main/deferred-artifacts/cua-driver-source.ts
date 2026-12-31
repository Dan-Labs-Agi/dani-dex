import { readFile } from "node:fs/promises";
import type { DeferredArtifactSource } from "./deferred-artifact-manager";

/**
 * The targets cua-driver is published for. The names match native-runtime.lock.json, which is the pin the
 * build already uses, so the download at runtime and the download at build time cannot drift apart.
 */
export const CUA_DRIVER_ARTIFACT_TARGETS = [
  "darwin-arm64",
  "darwin-x64",
  "linux-x64",
  "linux-arm64",
  "win32-x64",
] as const;

export type CuaDriverArtifactTarget = (typeof CUA_DRIVER_ARTIFACT_TARGETS)[number];

export interface CuaDriverLockedArtifact {
  readonly asset: string;
  readonly assetSha256: string;
  readonly downloadBytes: number;
}

export interface CuaDriverLockView {
  readonly repository: string;
  readonly tag: string;
  readonly version: string;
  readonly artifacts: Readonly<Record<CuaDriverArtifactTarget, CuaDriverLockedArtifact>>;
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, message: string): string {
  if (typeof value !== "string" || value.length === 0) throw new Error(message);
  return value;
}

function readArtifact(value: unknown, target: string): CuaDriverLockedArtifact {
  if (!isObject(value)) throw new Error(`native-runtime.lock.json has no artifact for ${target}.`);
  const asset = text(
    "asset" in value ? value.asset : undefined,
    `native-runtime.lock.json names no asset for ${target}.`,
  );
  const assetSha256 = text(
    "assetSha256" in value ? value.assetSha256 : undefined,
    `native-runtime.lock.json has no checksum for the ${target} cua-driver asset.`,
  );
  if (!/^[0-9a-f]{64}$/u.test(assetSha256)) {
    throw new Error(`native-runtime.lock.json has no complete sha256 for the ${target} cua-driver asset.`);
  }
  const downloadBytes = "downloadBytes" in value ? value.downloadBytes : undefined;
  if (typeof downloadBytes !== "number" || !Number.isInteger(downloadBytes) || downloadBytes <= 0) {
    throw new Error(`native-runtime.lock.json has no download size for the ${target} cua-driver asset.`);
  }
  return { asset, assetSha256, downloadBytes };
}

/**
 * Reads the pin the build already uses. Throws with the file's own problem rather than defaulting, because a
 * silently empty lock would turn into a download of nothing.
 */
export function parseCuaDriverLock(value: unknown): CuaDriverLockView {
  if (!isObject(value) || !("cuaDriver" in value) || !isObject(value.cuaDriver)) {
    throw new Error("native-runtime.lock.json has no cuaDriver entry.");
  }
  const lock = value.cuaDriver;
  const repository = text(
    "repository" in lock ? lock.repository : undefined,
    "native-runtime.lock.json is missing the cuaDriver repository.",
  );
  const tag = text("tag" in lock ? lock.tag : undefined, "native-runtime.lock.json is missing the cuaDriver tag.");
  const version = text(
    "version" in lock ? lock.version : undefined,
    "native-runtime.lock.json is missing the cuaDriver version.",
  );
  const artifacts = "artifacts" in lock ? lock.artifacts : undefined;
  if (!isObject(artifacts)) throw new Error("native-runtime.lock.json has no cuaDriver artifacts.");
  return {
    repository,
    tag,
    version,
    artifacts: {
      "darwin-arm64": readArtifact("darwin-arm64" in artifacts ? artifacts["darwin-arm64"] : undefined, "darwin-arm64"),
      "darwin-x64": readArtifact("darwin-x64" in artifacts ? artifacts["darwin-x64"] : undefined, "darwin-x64"),
      "linux-x64": readArtifact("linux-x64" in artifacts ? artifacts["linux-x64"] : undefined, "linux-x64"),
      "linux-arm64": readArtifact("linux-arm64" in artifacts ? artifacts["linux-arm64"] : undefined, "linux-arm64"),
      "win32-x64": readArtifact("win32-x64" in artifacts ? artifacts["win32-x64"] : undefined, "win32-x64"),
    },
  };
}

export async function loadCuaDriverLock(path: string): Promise<CuaDriverLockView> {
  return parseCuaDriverLock(JSON.parse(await readFile(path, "utf8")));
}

/** The release asset the build downloads today, expressed as something the runtime can fetch. */
export function cuaDriverSource(lock: CuaDriverLockView, target: CuaDriverArtifactTarget): DeferredArtifactSource {
  const artifact = lock.artifacts[target];
  return {
    url: `${lock.repository}/releases/download/${encodeURIComponent(lock.tag)}/${encodeURIComponent(artifact.asset)}`,
    sha256: artifact.assetSha256,
    bytes: artifact.downloadBytes,
    fileName: artifact.asset,
    archive: true,
  };
}
