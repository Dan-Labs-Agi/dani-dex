/**
 * Writes the build config for a lean package: the same electron-builder.yml with the resources that can
 * arrive on first use left out.
 *
 * Run with DANI_DEX_LEAN_BUILD=1 and pass the output to electron-builder:
 *   bun scripts/build/lean-config.ts && electron-builder --config electron-builder.lean.yml
 *
 * Nothing here is a judgement about what should ship: it removes only entries that a first-use download
 * can replace today. Remote desktop, voice and the operator broker stay in, because no published runtime
 * asset exists for them yet and a card with nothing to download is worse than a bigger package.
 */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const SOURCE = "electron-builder.yml";
const OUTPUT = "electron-builder.lean.yml";

/** The extraResources entries a first-use download replaces, matched by their source path. */
const DEFERRED_SOURCES = ["build/cua-driver/", "build/logo-colors"];

const lines = (await readFile(resolve(SOURCE), "utf8")).split("\n");
const kept: string[] = [];
const removed: string[] = [];

for (let index = 0; index < lines.length; index += 1) {
  const line = lines[index] ?? "";
  const deferred = DEFERRED_SOURCES.find(
    (source) =>
      line.trim() === `- from: ${source}` ||
      DEFERRED_SOURCES.some((prefix) => prefix.endsWith("/") && line.trim().startsWith(`- from: ${prefix}`)),
  );
  if (!deferred) {
    kept.push(line);
    continue;
  }
  // Drop the entry and its indented body (to:, filter:, and the filter's list items).
  const indent = line.length - line.trimStart().length;
  removed.push(line.trim());
  index += 1;
  while (index < lines.length) {
    const next = lines[index] ?? "";
    const nextIndent = next.length - next.trimStart().length;
    if (next.trim() !== "" && nextIndent <= indent) break;
    index += 1;
  }
  index -= 1;
}

// A packaged app has no environment to set, so the marker travels in the package's own metadata and the
// app reads it at startup. An ordinary build has no such field.
const marker = kept.join("\n").includes("\nextraMetadata:")
  ? kept.join("\n")
  : `${kept.join("\n")}\nextraMetadata:\n  daniDexLean: true`;
await writeFile(resolve(OUTPUT), `${marker}\n`);
process.stdout.write(`Wrote ${OUTPUT}.\n`);
for (const entry of removed) process.stdout.write(`  left out: ${entry}\n`);
if (removed.length === 0) process.stdout.write("  nothing to leave out: this config already ships lean.\n");
