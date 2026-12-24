import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  FEED_FILES,
  type ReleaseTarget,
  readFeedAddress,
  readFeedRelease,
  verifyFeedFile,
  versionOfArtifact,
} from "./update-feed";

const root = resolve(import.meta.dirname, "../../..");
const REPORT = join(root, ".dani-build", "update-feed-e2e.json");

interface Result {
  name: string;
  passed: boolean;
  error?: string;
}
const results: Result[] = [];
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  try {
    await run();
    results.push({ name, passed: true });
  } catch (error) {
    results.push({ name, passed: false, error: error instanceof Error ? error.message : String(error) });
  }
}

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

await check("the feed has one address, in electron-builder.yml", async () => {
  const source = await readFile(join(root, "electron-builder.yml"), "utf8");
  const address = readFeedAddress(source);
  assert.ok(source.includes(`url: ${address}`));
  assert.equal(new URL(FEED_FILES.windows, address).pathname, "/desktop/latest.yml");
});

for (const [target, architecture, name, names] of cases) {
  await check(`the feed gives the file of ${target} on ${architecture}`, () => {
    assert.deepEqual(readFeedRelease(feed("0.81.10", names), target, architecture), {
      version: "0.81.10",
      name,
      size: name.length,
      sha512: `sum-of-${name}==`,
    });
  });
}

await check("a feed that does not list the file of the architecture is refused", () => {
  assert.throws(
    () => readFeedRelease(feed("0.81.10", macNames.slice(0, 2)), "macos", "x64"),
    /latest-mac\.yml does not list dani-dex-0\.81\.10-x64\.zip/u,
  );
});

await check("a page that is not a feed is refused", () => {
  assert.throws(() => readFeedRelease("<html>Not found</html>", "windows", "x64"), /not valid/u);
});

await check("a version that is not x.y.z is refused", () => {
  assert.throws(() => readFeedRelease(feed("0.82.0-beta.1", ["a.exe"]), "windows", "x64"), /not x\.y\.z/u);
});

await check("the name of a release file gives its version", () => {
  assert.equal(versionOfArtifact("dani-dex-0.81.10-arm64.zip"), "0.81.10");
  assert.equal(versionOfArtifact("Dani-Dex-mac-arm64.zip"), null);
});

const content = "installer";
const release = {
  version: "0.81.10",
  name: "dani-dex-0.81.10-x64.exe",
  size: content.length,
  sha512: createHash("sha512").update(content).digest("base64"),
};
const directory = await mkdtemp(join(tmpdir(), "dani-dex-update-feed-"));
async function verify(downloaded: string): Promise<void> {
  const path = join(directory, release.name);
  await writeFile(path, downloaded);
  await verifyFeedFile(path, release);
}
try {
  await check("the file of the feed is accepted", () => verify(content));
  await check("a file that is cut off is refused", () =>
    assert.rejects(verify(content.slice(1)), /has 8 bytes\. The update feed gives 9 bytes\./u),
  );
  await check("a file of the same size with other bytes is refused", () =>
    assert.rejects(verify("Installer"), /is not the SHA-512 in the update feed/u),
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}

const passed = results.every((entry) => entry.passed);
await mkdir(dirname(REPORT), { recursive: true });
await writeFile(REPORT, `${JSON.stringify({ passed, results }, null, 2)}\n`);
for (const { name, passed: ok, error } of results)
  process.stdout.write(`${ok ? "pass" : "FAIL"}  ${name}${error ? `: ${error}` : ""}\n`);
process.stdout.write(`\nReport: ${REPORT}\n`);
process.exit(passed ? 0 : 1);
