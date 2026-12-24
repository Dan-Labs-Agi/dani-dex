import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { parse } from "yaml";
import { z } from "zod";
import { readUpdateManifest } from "../../release/update-rollout";

export type ReleaseTarget = "macos" | "windows" | "linux" | "linux-arm64";

export const FEED_FILES = {
  windows: "latest.yml",
  macos: "latest-mac.yml",
  linux: "latest-linux.yml",
  "linux-arm64": "latest-linux-arm64.yml",
} as const satisfies Record<ReleaseTarget, string>;

export interface FeedRelease {
  version: string;
  name: string;
  size: number;
  sha512: string;
}

const builderConfiguration = z.object({ publish: z.object({ url: z.url() }) });

export function readFeedAddress(source: string): string {
  return builderConfiguration.parse(parse(source)).publish.url.replace(/\/*$/u, "/");
}

export function releaseArtifactName(target: ReleaseTarget, architecture: string, version: string): string {
  if (target === "macos") return `dani-dex-${version}-${architecture === "arm64" ? "arm64" : "x64"}.zip`;
  if (target === "windows") return `dani-dex-${version}-x64.exe`;
  return `dani-dex-${version}-${target === "linux" ? "x86_64" : "arm64"}.AppImage`;
}

export function versionOfArtifact(name: string): string | null {
  return /^dani-dex-(\d+\.\d+\.\d+)-/u.exec(name)?.[1] ?? null;
}

export function readFeedRelease(source: string, target: ReleaseTarget, architecture: string): FeedRelease {
  const { version, files } = readUpdateManifest(source);
  if (!/^\d+\.\d+\.\d+$/u.test(version)) {
    throw new Error(`${FEED_FILES[target]} gives the version ${version}, which is not x.y.z.`);
  }
  const name = releaseArtifactName(target, architecture, version);
  const file = files.find((entry) => entry.url === name);
  if (!file) {
    throw new Error(
      `${FEED_FILES[target]} does not list ${name}. It lists ${files.map((entry) => entry.url).join(", ")}.`,
    );
  }
  return { version, name, size: file.size, sha512: file.sha512 };
}

export async function verifyFeedFile(path: string, release: FeedRelease): Promise<void> {
  const { size } = await stat(path);
  if (size !== release.size) {
    throw new Error(`${release.name} has ${size} bytes. The update feed gives ${release.size} bytes.`);
  }
  const hash = createHash("sha512");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest("base64") !== release.sha512) {
    throw new Error(`The SHA-512 of ${release.name} is not the SHA-512 in the update feed.`);
  }
}
