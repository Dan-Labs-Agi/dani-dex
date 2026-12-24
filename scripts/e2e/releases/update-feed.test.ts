import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FEED_FILES,
  type ReleaseTarget,
  readFeedAddress,
  readFeedRelease,
  verifyFeedFile,
  versionOfArtifact,
} from "./update-feed";

function feed(version: string, names: readonly string[]): string {
  const files = names.map((name) => `  - url: ${name}\n    sha512: sum-of-${name}==\n    size: ${name.length}`);
  return `version: ${version}\nfiles:\n${files.join("\n")}\npath: ${names[0]}\nsha512: sum-of-${names[0]}==\nreleaseDate: '2026-12-15T07:15:11.275Z'\n`;
}

const macNames = [
  "dani-dex-0.81.10-arm64.zip",
  "dani-dex-0.81.10-arm64.dmg",
  "dani-dex-0.81.10-x64.zip",
  "dani-dex-0.81.10-x64.dmg",
];

const cases: [ReleaseTarget, string, string, readonly string[]][] = [
  ["windows", "x64", "dani-dex-0.81.10-x64.exe", ["dani-dex-0.81.10-x64.exe"]],
  ["macos", "arm64", "dani-dex-0.81.10-arm64.zip", macNames],
  ["macos", "x64", "dani-dex-0.81.10-x64.zip", macNames],
  ["linux", "x64", "dani-dex-0.81.10-x86_64.AppImage", ["dani-dex-0.81.10-x86_64.AppImage"]],
  ["linux-arm64", "arm64", "dani-dex-0.81.10-arm64.AppImage", ["dani-dex-0.81.10-arm64.AppImage"]],
];

describe("the update feed", () => {
  it("has one address, in electron-builder.yml", async () => {
    const source = await readFile(resolve(import.meta.dirname, "../../../electron-builder.yml"), "utf8");
    const address = readFeedAddress(source);
    expect(source).toContain(`url: ${address}`);
    expect(new URL(FEED_FILES.windows, address).pathname).toBe("/desktop/latest.yml");
  });

  it.each(cases)("gives the file of %s on %s", (target, architecture, name, names) => {
    expect(readFeedRelease(feed("0.81.10", names), target, architecture)).toEqual({
      version: "0.81.10",
      name,
      size: name.length,
      sha512: `sum-of-${name}==`,
    });
  });

  it("refuses a feed that does not list the file of the architecture", () => {
    expect(() => readFeedRelease(feed("0.81.10", macNames.slice(0, 2)), "macos", "x64")).toThrow(
      "latest-mac.yml does not list dani-dex-0.81.10-x64.zip",
    );
  });

  it("refuses a page that is not a feed and a version that is not x.y.z", () => {
    expect(() => readFeedRelease("<html>Not found</html>", "windows", "x64")).toThrow("not valid");
    expect(() => readFeedRelease(feed("0.82.0-beta.1", ["a.exe"]), "windows", "x64")).toThrow("not x.y.z");
  });

  it("reads the version in the name of a release file", () => {
    expect(versionOfArtifact("dani-dex-0.81.10-arm64.zip")).toBe("0.81.10");
    expect(versionOfArtifact("Dani-Dex-mac-arm64.zip")).toBeNull();
  });
});

describe("the check of a downloaded release", () => {
  const content = "installer";
  const release = {
    version: "0.81.10",
    name: "dani-dex-0.81.10-x64.exe",
    size: content.length,
    sha512: createHash("sha512").update(content).digest("base64"),
  };
  let directory = "";

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "dani-dex-update-feed-"));
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  async function verify(downloaded: string): Promise<void> {
    const path = join(directory, release.name);
    await writeFile(path, downloaded);
    await verifyFeedFile(path, release);
  }

  it("accepts the file of the feed", async () => {
    await expect(verify(content)).resolves.toBeUndefined();
  });

  it("refuses a file that is cut off", async () => {
    await expect(verify(content.slice(1))).rejects.toThrow("has 8 bytes. The update feed gives 9 bytes.");
  });

  it("refuses a file of the same size with other bytes", async () => {
    await expect(verify("Installer")).rejects.toThrow("is not the SHA-512 in the update feed");
  });
});
