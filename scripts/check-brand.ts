/**
 * Brand gate: greps the strings a person can see - translations, provider display
 * names, app metadata, workflows, docs and marketplace content - for retired brand
 * names and domains, and fails on a new or grown hit.
 *
 * A surface can name structural JSON keys whose values are ids rather than copy;
 * those values are stripped before matching, the way translation keys are.
 *
 * The patterns and the scanned surfaces live in scripts/check-brand.patterns.json.
 * The known hits live in scripts/check-brand.allowlist.json as a ratchet: every
 * allowlisted file carries its current hit count and the reason it cannot change
 * yet, a cleanup shrinks the count, and any hit above the count or in a new file
 * fails the build. `bun scripts/check-brand.ts --update` rewrites the counts after
 * a cleanup; review the diff it makes.
 *
 * Standard library only, so the CI job runs with `install: none`.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PATTERNS_PATH = join(import.meta.dirname, "check-brand.patterns.json");
const ALLOWLIST_PATH = join(import.meta.dirname, "check-brand.allowlist.json");

interface PatternConfig {
  id: string;
  regex: string;
  flags?: string;
}

interface SurfaceConfig {
  id: string;
  include: string[];
  exclude?: string[];
  /** Strip the leading "key": of each line before matching (translation catalogs). */
  stripMessageKeys?: boolean;
  /** Match only lines that set a display-facing field. */
  displayFieldsOnly?: boolean;
  /**
   * Strip the value of these structural JSON keys before matching. They carry a
   * provider id the build switches on, not copy a person reads, so the value is
   * not something a brand cleanup can rename.
   */
  stripJsonValues?: string[];
}

interface PatternsFile {
  patterns: PatternConfig[];
  surfaces: SurfaceConfig[];
}

interface AllowlistEntry {
  allowed: number;
  reason: string;
}

interface AllowlistFile {
  files: Record<string, AllowlistEntry>;
}

interface Hit {
  line: number;
  patternId: string;
  preview: string;
}

interface FileResult {
  path: string;
  surfaceId: string;
  hits: Hit[];
}

const TEXT_EXTENSIONS = new Set([
  ".css",
  ".html",
  ".js",
  ".cjs",
  ".mjs",
  ".json",
  ".jsonc",
  ".md",
  ".mts",
  ".cts",
  ".sh",
  ".toml",
  ".ts",
  ".tsx",
  ".txt",
  ".xml",
  ".yaml",
  ".yml",
]);

const SKIP_DIRECTORIES = new Set(["node_modules", ".git", "dist", "out", "coverage"]);

const MAX_FILE_BYTES = 2 * 1024 * 1024;

function globToRegExp(glob: string): RegExp {
  let source = "";
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index];
    if (char === "*") {
      if (glob[index + 1] === "*") {
        if (glob[index + 2] === "/") {
          source += "(?:[^/]+/)*";
          index += 2;
        } else {
          source += ".*";
          index += 1;
        }
      } else {
        source += "[^/]*";
      }
    } else if (char !== undefined && "\\^$.|?+()[]{}".includes(char)) {
      source += `\\${char}`;
    } else {
      source += char;
    }
  }
  return new RegExp(`^${source}$`);
}

function isTextFile(path: string): boolean {
  const dot = path.lastIndexOf(".");
  if (dot <= 0) return false;
  return TEXT_EXTENSIONS.has(path.slice(dot).toLowerCase());
}

function walk(directory: string, collected: string[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".github") continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue;
      walk(full, collected);
    } else if (entry.isFile() && isTextFile(entry.name)) {
      collected.push(full);
    }
  }
}

function stripMessageKey(line: string): string {
  const match = /^(\s*"[^"\\]*(?:\\.[^"\\]*)*"\s*:\s*)/.exec(line);
  return match ? line.slice(match[0].length) : line;
}

function stripJsonValue(line: string, keys: string[]): string {
  const indent = line.length - line.trimStart().length;
  const body = line.slice(indent);
  for (const key of keys) {
    const head = '"' + key + '"';
    if (!body.startsWith(head)) continue;
    const colon = body.indexOf(":");
    const open = colon === -1 ? -1 : body.indexOf('"', colon);
    if (open === -1) continue;
    const close = body.indexOf('"', open + 1);
    if (close === -1) continue;
    return line.slice(0, indent) + body.slice(0, open + 1) + body.slice(close);
  }
  return line;
}

const DISPLAY_FIELD = /\b(displayName|productName)\b/;

function scanFile(
  path: string,
  surface: SurfaceConfig,
  patterns: { id: string; regex: RegExp }[],
): FileResult | undefined {
  const stats = statSync(path);
  if (stats.size > MAX_FILE_BYTES) return undefined;
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
  const hits: Hit[] = [];
  const lines = text.split("\n");
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    let line = lines[lineIndex] ?? "";
    if (surface.stripMessageKeys) line = stripMessageKey(line);
    if (surface.stripJsonValues) line = stripJsonValue(line, surface.stripJsonValues);
    if (surface.displayFieldsOnly && !DISPLAY_FIELD.test(line)) continue;
    for (const pattern of patterns) {
      pattern.regex.lastIndex = 0;
      const matches = line.match(pattern.regex);
      if (!matches) continue;
      for (let count = 0; count < matches.length; count += 1) {
        hits.push({
          line: lineIndex + 1,
          patternId: pattern.id,
          preview: line.trim().slice(0, 120),
        });
      }
    }
  }
  if (hits.length === 0) return undefined;
  return { path: relative(ROOT, path), surfaceId: surface.id, hits };
}

function loadJson<T>(path: string): T {
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: the JSON files are repo-owned and read once
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

const out = (line: string): void => {
  process.stdout.write(`${line}\n`);
};
const err = (line: string): void => {
  process.stderr.write(`${line}\n`);
};

function main(): void {
  const update = process.argv.includes("--update");
  const config = loadJson<PatternsFile>(PATTERNS_PATH);
  const allowlist = loadJson<AllowlistFile>(ALLOWLIST_PATH);
  const patterns = config.patterns.map((pattern) => ({
    id: pattern.id,
    regex: new RegExp(pattern.regex, pattern.flags ?? "gi"),
  }));

  const allFiles: string[] = [];
  walk(ROOT, allFiles);

  const claimed = new Set<string>();
  const results: FileResult[] = [];
  for (const surface of config.surfaces) {
    const includes = surface.include.map(globToRegExp);
    const excludes = (surface.exclude ?? []).map(globToRegExp);
    for (const file of allFiles) {
      const path = relative(ROOT, file);
      if (claimed.has(path)) continue;
      if (!includes.some((include) => include.test(path))) continue;
      if (excludes.some((exclude) => exclude.test(path))) continue;
      const result = scanFile(file, surface, patterns);
      claimed.add(path);
      if (result) results.push(result);
    }
  }
  results.sort((a, b) => a.path.localeCompare(b.path));

  if (update) {
    const next: AllowlistFile = { files: {} };
    for (const result of results) {
      const previous = allowlist.files[result.path];
      next.files[result.path] = {
        allowed: result.hits.length,
        reason: previous?.reason ?? "Existing hits when the gate was added; a cleanup shrinks this count.",
      };
    }
    writeFileSync(ALLOWLIST_PATH, `${JSON.stringify(next, null, 2)}\n`);
    out(`check-brand: allowlist rewritten with ${results.length} file(s); review the diff before committing.`);
    return;
  }

  const failures: string[] = [];
  const notes: string[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    seen.add(result.path);
    const entry = allowlist.files[result.path];
    if (!entry) {
      failures.push(`new file with ${result.hits.length} hit(s): ${result.path} (surface ${result.surfaceId})`);
    } else if (result.hits.length > entry.allowed) {
      failures.push(`${result.path}: ${result.hits.length} hit(s), allowlist has ${entry.allowed}`);
    } else if (result.hits.length < entry.allowed) {
      notes.push(
        `${result.path}: down to ${result.hits.length} hit(s) from ${entry.allowed} - run with --update to ratchet`,
      );
    }
  }
  for (const path of Object.keys(allowlist.files)) {
    if (!seen.has(path)) notes.push(`${path}: no hits left, the allowlist entry can go`);
  }

  if (failures.length > 0) {
    err(`check-brand: ${failures.length} violation(s)`);
    for (const failure of failures) err(`  ${failure}`);
    for (const result of results) {
      const entry = allowlist.files[result.path];
      if (entry && result.hits.length <= entry.allowed) continue;
      const shown = entry ? result.hits.slice(entry.allowed) : result.hits.slice(0, 20);
      for (const hit of shown) {
        err(`  ${result.path}:${hit.line} [${hit.patternId}] ${hit.preview}`);
      }
    }
    err(
      "A retired brand name or domain reached a user-visible string. Rename it, or - only when the string cannot change yet - add the file to scripts/check-brand.allowlist.json with the reason.",
    );
    process.exitCode = 1;
  } else {
    out(`check-brand: clean - ${results.length} allowlisted file(s), no new or grown hits.`);
  }
  for (const note of notes) out(`check-brand: note: ${note}`);
}

main();
