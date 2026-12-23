import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { IDENTIFIERS_ONLY_PATHS, KEEP, SKIP_PATHS, TOOL_WITHOUT_UNDERSCORE } from "./keep-list";

const ROOT = resolve(import.meta.dirname, "../..");
const dryRun = process.argv.includes("--dry-run");
const report = process.argv.includes("--report");
const OLD = /openbot/iu;
const keep = new RegExp(KEEP.flatMap((rule) => rule.patterns).join("|"), "gu");
const COMPARE_PATHS =
  /^apps\/auth-api\/(?:src\/(?:content|components|routes)\/compare\/|src\/styles\.css$|content-image)/u;

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

const matches = (path: string, patterns: readonly RegExp[]) => patterns.some((pattern) => pattern.test(path));

function constantRule(sources: Iterable<[string, string]>): RegExp {
  const declared = new Set<string>();
  const environment = new Set<string>();
  for (const [path, text] of sources) {
    const script = /\.[cm]?[jt]sx?$/u.test(path);
    const uses = script
      ? /\benv(?:ironment)?\??(?:\.|\[["'])OPENBOT(_[A-Z0-9_]+)\b/gu
      : /(?:\$\{?|secrets\.|vars\.|env\.|^\s*(?:export |- )?)OPENBOT(_[A-Z0-9_]+)\b/gmu;
    if (script)
      for (const [, name = ""] of text.matchAll(
        /\b(?:const|let|type|enum|interface)\s+(?:OPENBOT|DANI_DEX)(_[A-Z0-9_]+)\b/gu,
      ))
        declared.add(name);
    for (const [, name = ""] of text.matchAll(uses)) environment.add(name);
  }
  const names = [...declared].filter((name) => !environment.has(name)).sort((a, b) => b.length - a.length);
  return new RegExp(`(?<![A-Za-z0-9])OPENBOT(${names.join("|") || "(?!)"})(?![A-Z0-9_])`, "gu");
}

function desktopApi(text: string): string {
  return text
    .replace(/\b(window|globalThis|self|win)(\)?[?!]?\.)openbot\b(?![-(])/gu, "$1$2daniDex")
    .replace(/\["openbot"\]/gu, '["daniDex"]')
    .replace(/"openbot"(?= in window)/gu, '"daniDex"')
    .replace(/stubGlobal\("openbot"/gu, 'stubGlobal("daniDex"')
    .replace(/exposeInMainWorld\("openbot"/gu, 'exposeInMainWorld("daniDex"')
    .replace(/\bopenbot(\??: (?:\w+<)?OpenBotDesktopApi)/gu, "daniDex$1");
}

function identifiers(text: string, constants: RegExp): string {
  return text
    .replaceAll("@openbot/", "@dani-dex/")
    .replaceAll("--openbot-", "--dani-")
    .replaceAll("data-openbot-", "data-dani-")
    .replace(/\bdataset(\??)\.openbot(?=[A-Z])/gu, "dataset$1.dani")
    .replace(constants, "DANI_DEX$1")
    .replace(/__OPENBOT_(PERF_PROBES|X_NOTES)__/gu, "__DANI_DEX_$1__")
    .replace(/([A-Z0-9]_)OPENBOT(?=_[A-Z]|\b)/gu, "$1DANI_DEX")
    .replace(/\bOPENBOT(?= ·)/gu, "DANI DEX")
    .replace(/(?<![\w"'`-])OPENBOT(?![\w-]| PATCH)/gu, "DANI_DEX")
    .replace(/\.openbot-(?=build|browser-test)/gu, ".dani-")
    .replace(/(?<![A-Za-z0-9_@-])openbot-(?=(?:database|tools|tool-router)\b)/gu, "dani-dex-")
    .replace(/\bmock-openbot\b/gu, "mock-dani-dex")
    .replace(
      /(?<![\w./-])openbot(?= (?:login|logout|status|mobile-connect|version|logs|uninstall|<command>))/gu,
      "dani-dex",
    )
    .replace(/(?:(?<=\\n)|(?<![A-Za-z0-9_]))OpenBot(?:a|em|owi)?(?![A-Za-z0-9_])/gu, "Dani Dex")
    .replace(/OpenBot/gu, "DaniDex")
    .replace(/Openbot(?=[A-Z]|\b)/gu, "DaniDex")
    .replace(/(?<![A-Za-z0-9])openBot/gu, "daniDex")
    .replace(/(?<![A-Za-z0-9])(_*)openbot(?=[A-Z])/gu, "$1daniDex");
}

function names(text: string): string {
  const tool = `(?:\\$\\{|(?:[a-z]+_[a-z_]+|${TOOL_WITHOUT_UNDERSCORE.join("|")})\\b(?!\\())`;
  return text
    .replace(/(?<=mcp__(?:editor_)?)openbot(?=__|_browser__|_\w+__)/gu, "dani")
    .replace(/(?<![A-Za-z0-9_])openbot(?=__[a-z])/gu, "dani")
    .replace(/(?<![A-Za-z0-9_])openbot_browser(?![A-Za-z0-9])/gu, "dani_browser")
    .replace(new RegExp(`(?<![\\w@/.]|[\\w]-)openbot\\.(?=${tool})`, "gu"), "dani.")
    .replace(/\b(namespace: ")openbot"/gu, '$1dani"')
    .replace(/(?<![A-Za-z0-9_@-])openbot-(?=[a-z0-9$*{([])/gu, "dani-dex-")
    .replace(/(?<=["'`])openbot\/(?=[A-Za-z])/gu, "dani-dex/")
    .replace(/(?<=\b(?:without|two|all)-)openbot\b/gu, "dani-dex")
    .replace(/\btools\.openbot\b/gu, "tools.dani")
    .replace(/(?<![a-z0-9])__openbot_(?=[a-z])/gu, "__dani_dex_");
}

const OTHER_LANGUAGE = /^packages\/i18n\/src\/messages\/(?!en\/)/u;

function rebrand(path: string, text: string, constants: RegExp): string {
  const kept: string[] = [];
  const masked = desktopApi(text).replace(keep, (match) => `\uE000${kept.push(match) - 1}\uE000`);
  let next = identifiers(masked, constants);
  if (!matches(path, IDENTIFIERS_ONLY_PATHS)) next = names(next);
  if (!OTHER_LANGUAGE.test(path)) next = next.replace(/\b([Aa])n(?= [`"']?[Dd]ani[-_ .])/gu, "$1");
  if (COMPARE_PATHS.test(path)) next = next.replace(/(?<![\w/-])openbot(?![\w/-])/gu, "daniDex");
  return next.replace(/\uE000(\d+)\uE000/gu, (_, index) => kept[Number(index)] ?? "");
}

const paths = git("ls-files", "-z")
  .split("\0")
  .filter((path) => path !== "" && !matches(path, SKIP_PATHS));
const texts = new Map<string, string>();
const declarations = new Map<string, string>();
for (const path of paths) {
  if (!existsSync(resolve(ROOT, path))) continue;
  const bytes = readFileSync(resolve(ROOT, path));
  const text = bytes.toString("utf8");
  if (/\bDANI_DEX_/u.test(text)) declarations.set(path, text);
  if (!bytes.includes(0) && bytes.equals(Buffer.from(text)) && OLD.test(text)) texts.set(path, text);
}
const constants = constantRule([...declarations, ...texts]);

const changed: string[] = [];
for (const [path, text] of texts) {
  const next = rebrand(path, text, constants);
  if (next === text) continue;
  changed.push(path);
  texts.set(path, next);
  if (!dryRun) writeFileSync(resolve(ROOT, path), next);
}

let moved = 0;
for (const path of paths.filter((entry) => OLD.test(entry) && !matches(entry, IDENTIFIERS_ONLY_PATHS))) {
  const target = rebrand(path, path, constants);
  if (target === path) continue;
  moved += 1;
  if (dryRun) {
    process.stdout.write(`move ${path} -> ${target}\n`);
    continue;
  }
  mkdirSync(dirname(resolve(ROOT, target)), { recursive: true });
  git("mv", path, target);
  const index = changed.indexOf(path);
  if (index >= 0) changed[index] = target;
}

if (!dryRun) {
  const formatted = changed.filter(
    (path) => /\.(?:[cm]?[jt]sx?|jsonc?|css)$/u.test(path) && existsSync(resolve(ROOT, path)),
  );
  for (let start = 0; start < formatted.length; start += 400) {
    const files = formatted.slice(start, start + 400);
    const biome = spawnSync(
      "bunx",
      ["biome", "check", "--write", "--linter-enabled=false", "--no-errors-on-unmatched", ...files],
      {
        cwd: ROOT,
        encoding: "utf8",
      },
    );
    if (biome.status !== 0) throw new Error(`Biome failed: ${biome.stderr.slice(0, 2_000)}`);
  }
}

if (report) {
  const left = new Map<string, number>();
  for (const text of texts.values())
    for (const [token] of text.replace(keep, "").matchAll(/[\w@./:$-]*openbot[\w@./:$-]*/giu))
      left.set(token, (left.get(token) ?? 0) + 1);
  for (const [token, count] of [...left].sort((a, b) => b[1] - a[1])) process.stdout.write(`left ${count} ${token}\n`);
}
process.stdout.write(`${changed.length} files changed, ${moved} files moved.\n`);
