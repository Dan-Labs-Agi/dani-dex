// Splits an osv-scanner result into the findings that can reach a user and the ones that only exist in
// build tooling. A finding is shipped when its package is reachable from a workspace's production
// dependencies in the same lockfile. Reachability is by package name, which is deliberately coarse:
// when one production path reaches a package, every advisory on that package is treated as shipped,
// so this can hold a build but cannot wave a shipped finding through.
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The desktop app is what this repository ships, and its production graph is the root lockfile.
// mobile/bun.lock is scanned and printed, but it cannot block: apps/mobile depends on `expo`, and
// `expo` carries @expo/cli and metro, so the whole Expo toolchain looks like a production dependency
// there. None of it is in the bundle Metro builds, and the mobile release path has its own scan.
const BLOCKING_LOCKFILES = ["bun.lock"];
const LOCKFILES = ["mobile/bun.lock", "bun.lock"];

function readLockfile(path) {
  const raw = readFileSync(path, "utf8");
  try {
    return JSON.parse(raw);
  } catch {
    // bun.lock is JSON with trailing commas.
    return JSON.parse(raw.replace(/,(\s*[}\]])/g, "$1"));
  }
}

function packageName(entry) {
  const resolved = entry?.[0] ?? "";
  const at = resolved.lastIndexOf("@");
  return at > 0 ? resolved.slice(0, at) : resolved;
}

export function productionPackages(lockfile) {
  const entries = lockfile.packages ?? {};
  const byName = new Map();
  for (const [key, entry] of Object.entries(entries)) {
    const name = packageName(entry) || key;
    if (!byName.has(name)) byName.set(name, entry);
  }
  const queue = [];
  for (const workspace of Object.values(lockfile.workspaces ?? {})) {
    for (const name of Object.keys(workspace.dependencies ?? {})) queue.push(name);
  }
  const seen = new Set();
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    const entry = byName.get(name);
    const meta = entry?.[2] ?? {};
    for (const section of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      for (const dependency of Object.keys(meta[section] ?? {})) queue.push(dependency);
    }
  }
  return seen;
}

function rowsFor(osv, shippedOnly) {
  const rows = [];
  for (const result of osv.results ?? []) {
    const sourcePath = (result.source?.path ?? "").replaceAll("\\", "/");
    // Longest first, so mobile/bun.lock is not read as the root bun.lock.
    const lockfile = LOCKFILES.find((candidate) => sourcePath === candidate || sourcePath.endsWith(`/${candidate}`));
    if (!lockfile) continue;
    const shipped = productionPackages(readLockfile(join(process.cwd(), lockfile)));
    for (const entry of result.packages ?? []) {
      const name = entry.package?.name ?? "";
      const isShipped = BLOCKING_LOCKFILES.includes(lockfile) && shipped.has(name);
      if (isShipped !== shippedOnly) continue;
      for (const group of entry.groups ?? []) {
        rows.push({
          severity: Number(group.max_severity ?? 0),
          ecosystem: entry.package?.ecosystem ?? "",
          name,
          version: entry.package?.version ?? "",
          ids: (group.ids ?? []).join(", "),
          lockfile,
        });
      }
    }
  }
  return rows.sort((left, right) => right.severity - left.severity);
}

function table(rows) {
  if (rows.length === 0) return "No known vulnerabilities.";
  const lines = [
    "| CVSS | Ecosystem | Package | Advisories | Lockfile |",
    "| --- | --- | --- | --- | --- |",
    ...rows.map(
      (row) => `| ${row.severity} | ${row.ecosystem} | ${row.name}@${row.version} | ${row.ids} | ${row.lockfile} |`,
    ),
  ];
  return lines.join("\n");
}

const osvPath = process.argv[2];
const mode = process.argv[3] ?? "shipped";
const osv = JSON.parse(readFileSync(osvPath, "utf8"));
const rows = rowsFor(osv, mode === "shipped");
process.stdout.write(`${table(rows)}\n`);
if (mode === "shipped") {
  const blocking = rows.filter((row) => row.severity >= 7);
  if (blocking.length > 0) {
    process.stderr.write(`::error title=High vulnerability::${String(blocking.length)} in shipped dependencies\n`);
    process.exit(1);
  }
}
