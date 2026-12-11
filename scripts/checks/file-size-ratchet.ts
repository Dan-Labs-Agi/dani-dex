import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export const LINE_LIMIT = 1_500;
const BASELINE_FILE = "scripts/checks/file-size-ratchet.baseline.json";
const SOURCE = /\.(ts|tsx)$/u;
const SKIPPED = /(^|\/)(vendor|node_modules|dist|out|i18n|locales)\//u;

export function isMeasured(path: string): boolean {
  return SOURCE.test(path) && !SKIPPED.test(path);
}

/**
 * A file over the limit may stay, but it may not grow, and a new file may not pass the limit.
 * Shrinking a listed file is always fine; lower its number in the baseline to lock the gain in.
 */
export function ratchetProblems(
  sizes: ReadonlyMap<string, number>,
  baseline: Readonly<Record<string, number>>,
  limit = LINE_LIMIT,
): string[] {
  const problems: string[] = [];
  for (const [path, lines] of sizes) {
    if (lines <= limit) continue;
    const allowed = baseline[path];
    if (allowed === undefined) problems.push(`${path} has ${lines} lines. New files stay under ${limit}.`);
    else if (lines > allowed) problems.push(`${path} grew from ${allowed} to ${lines} lines. Move code out instead.`);
  }
  return problems;
}

function trackedFiles(): string[] {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter((path) => path !== "" && isMeasured(path));
}

function measure(paths: readonly string[]): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const path of paths) {
    try {
      sizes.set(path, readFileSync(path, "utf8").split("\n").length);
    } catch {
      // A file that is tracked but missing on disk is not measured.
    }
  }
  return sizes;
}

function main(): void {
  const sizes = measure(trackedFiles());
  if (process.argv.includes("--write-baseline")) {
    const listed = Object.fromEntries(
      [...sizes].filter(([, lines]) => lines > LINE_LIMIT).sort(([left], [right]) => left.localeCompare(right)),
    );
    process.stdout.write(`${JSON.stringify(listed, null, 2)}\n`);
    return;
  }
  const baseline: Record<string, number> = JSON.parse(readFileSync(BASELINE_FILE, "utf8"));
  const problems = ratchetProblems(sizes, baseline);
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  if (problems.length > 0) process.exit(1);
}

if (import.meta.main) main();
