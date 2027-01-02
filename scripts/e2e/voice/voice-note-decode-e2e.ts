import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { withoutElectronRuntimeFlags } from "../../lib/electron-spawn-env";

const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".dani-build", "voice-note-decode-e2e");
const electronPath = join(
  ROOT,
  "node_modules",
  "electron",
  "dist",
  readFileSync(join(ROOT, "node_modules", "electron", "path.txt"), "utf8").trim(),
);

await mkdir(OUT, { recursive: true });
const root = await mkdtemp(join(tmpdir(), "dani-dex-voice-decode-"));
try {
  const audio = join(root, "voice.ogg");
  const generated = spawnSync("ffmpeg", [
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=2",
    "-c:a",
    "libopus",
    audio,
  ]);
  assert.equal(generated.status, 0, "ffmpeg could not make the Ogg/Opus sample.");
  const damaged = join(root, "damaged.ogg");
  await writeFile(damaged, "not audio");
  const bundle = join(root, "voice-note-decode-electron.mjs");
  const build = spawnSync(process.execPath, [
    "build",
    join(ROOT, "scripts/e2e/voice", "voice-note-decode-electron.ts"),
    "--target=node",
    "--format=esm",
    "--external=electron",
    `--outfile=${bundle}`,
  ]);
  assert.equal(build.status, 0, `bun build failed: ${build.stderr.toString()}`);
  const report = join(OUT, "report.json");
  const run = spawnSync(
    electronPath,
    [
      bundle,
      `--user-data=${join(root, "user-data")}`,
      `--audio=${audio}`,
      `--damaged=${damaged}`,
      `--report=${report}`,
    ],
    { env: withoutElectronRuntimeFlags(process.env), timeout: 60_000 },
  );
  assert.equal(run.status, 0, `Electron failed: ${run.stderr.toString()}`);
  process.stdout.write(readFileSync(report, "utf8"));
} finally {
  await rm(root, { recursive: true, force: true }).catch(() => undefined);
}
