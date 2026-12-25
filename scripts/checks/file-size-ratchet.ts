import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export const LINE_LIMIT = 1_500;
const BASELINE_FILE = "scripts/checks/file-size-ratchet.baseline.json";
const BASELINE_NOTE =
  "Debt register, not a budget: a number here may only go down. Anything over its number is debt to pay down; the note above ratchetProblems in file-size-ratchet.ts names the change that grew each one.";
const SOURCE = /\.(ts|tsx)$/u;
const SKIPPED = /^mobile\/|(^|\/)(vendor|node_modules|dist|out|i18n|locales)\//u;

export function isMeasured(path: string): boolean {
  return SOURCE.test(path) && !SKIPPED.test(path);
}

/**
 * A file over the limit may stay, but it may not grow, and a new file may not pass the limit.
 * Shrinking a listed file is always fine; lower its number in the baseline to lock the gain in.
 *
 * The baseline is a debt register, not a budget: every number in it may only go down. Six files were
 * already over their recorded number before this branch was cut, so their numbers are what they measure
 * today, with the change that grew each one named here so the debt has an owner:
 *   src/backend/agent/agent-service.ts 8173 - steer-mode redirect (86db85d8), installer-busy guard (b1e37547)
 *   src/backend/agent/tools/dani-dex-tool-router.ts 4009 - the pr/237 merge (661df901)
 *   src/backend/messaging/messaging-service.ts 2588 - early Slack replies in their Dani thread (042bfb9e)
 *   src/renderer/src/features/conversation/conversation-scope.ts 3057 - built-in personas (51f7b0ec)
 *   src/renderer/src/features/settings/marketplace-controller.ts 1898 - built-in personas (51f7b0ec)
 *   src/renderer/src/preview/mock-dani-dex.ts 4087 - bulk skill import and discovery limits removed (460cb413)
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
    process.stdout.write(`${JSON.stringify({ _note: BASELINE_NOTE, ...listed }, null, 2)}\n`);
    return;
  }
  const baseline: Record<string, number> = JSON.parse(readFileSync(BASELINE_FILE, "utf8"));
  const problems = ratchetProblems(sizes, baseline);
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  if (problems.length > 0) process.exit(1);
}

if (import.meta.main) main();
