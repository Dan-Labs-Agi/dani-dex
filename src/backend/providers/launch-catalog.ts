import { cp, lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { LaunchCatalogResult } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { readSkillFrontmatter } from "../skills/skill-frontmatter";

/** Written into each skill folder this module copies, so a later run knows the folder is its own. */
const LAUNCH_CATALOG_MARKER = ".dani-launch-catalog.json";
const MAX_SKILL_FILE_BYTES = 256 * 1024;
const SKIPPED_FOLDERS = new Set(["references", "scripts", "node_modules", "assets"]);
type Issue = LaunchCatalogResult["issues"][number];

export interface LaunchCatalogSkill {
  slug: string;
  directory: string;
}

function missing(error: unknown): boolean {
  return isDynamicRecord(error) && error.code === "ENOENT";
}

async function walk(root: string, directory: string, found: string[], issues: Issue[]): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
    if (!missing(error) || relative(root, directory).includes(sep))
      issues.push({ entry: relative(root, directory), reason: "unreadable" });
    return [];
  });
  if (entries.some((entry) => entry.name === "SKILL.md")) found.push(directory);
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.name.startsWith(".") && !SKIPPED_FOLDERS.has(entry.name))
      await walk(root, join(directory, entry.name), found, issues);
  }
}

/** The skills of the catalog: the team's own first, then the bundles. One skill per slug. */
export async function listLaunchCatalog(root: string): Promise<LaunchCatalogSkill[]> {
  return (await scanLaunchCatalog(root)).skills;
}

async function scanLaunchCatalog(root: string, only?: ReadonlySet<string>) {
  const directories: string[] = [];
  const issues: Issue[] = [];
  await walk(root, join(root, "skills"), directories, issues);
  await walk(root, join(root, "bundles"), directories, issues);
  const seen = new Set<string>();
  const skills: LaunchCatalogSkill[] = [];
  for (const directory of directories) {
    const name = directory.split(sep).at(-1) ?? "";
    const inPstack = relative(root, directory).split(sep).slice(0, 2).join("/") === "bundles/pstack";
    const slug = inPstack ? `pstack-${name}` : name;
    if (only && !only.has(slug)) continue;
    const entry = relative(root, directory);
    if (!/^[a-z0-9][a-z0-9._-]{0,127}$/u.test(slug) || seen.has(slug)) {
      issues.push({ entry, reason: seen.has(slug) ? "duplicate" : "invalid" });
      continue;
    }
    seen.add(slug);
    skills.push({ slug, directory });
  }
  for (const slug of only ?? []) {
    if (!seen.has(slug)) issues.push({ entry: slug, reason: "missing" });
  }
  return { skills, issues };
}

/** The app wants the front matter name to be the folder name. The catalog's own names are titles. */
export function withSlugName(text: string, slug: string): string {
  const match = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---)/u.exec(text);
  if (!match) return text;
  const [whole, open, body = "", close = ""] = match;
  const line = `name: ${slug}`;
  const edited = /^name:.*$/mu.test(body) ? body.replace(/^name:.*$/mu, line) : `${line}\n${body}`;
  return `${open}${edited}${close}${text.slice(whole.length)}`;
}

async function readSkillMarkdown(directory: string, slug: string, normalizeName = false): Promise<string | null> {
  const file = join(directory, "SKILL.md");
  const details = await lstat(file);
  if (!details.isFile() || details.size > MAX_SKILL_FILE_BYTES) return null;
  const raw = await readFile(file, "utf8");
  const text = normalizeName ? withSlugName(raw, slug) : raw;
  return readSkillFrontmatter(text, slug).problem === undefined ? text : null;
}

/**
 * Copies the catalog's skills into the shared skills folder when `install` is true. Never replaces a folder it did
 * not write. With `only`, just those slugs are considered, so a team can bring in the skills it needs.
 */
export async function installLaunchCatalog(
  root: string,
  folder: string,
  install: boolean,
  only?: ReadonlySet<string>,
): Promise<LaunchCatalogResult> {
  const { skills, issues } = await scanLaunchCatalog(root, only);
  const result: LaunchCatalogResult = { total: 0, installed: 0, existing: 0, skipped: 0, folder, issues };
  for (const skill of skills) {
    const entry = relative(root, skill.directory);
    const text = await readSkillMarkdown(skill.directory, skill.slug, true).catch(() => undefined);
    if (text == null) {
      issues.push({ entry, reason: text === null ? "invalid" : "unreadable" });
      continue;
    }
    result.total += 1;
    const target = join(folder, skill.slug);
    let created = false;
    try {
      const existing = await lstat(target).catch((error: unknown) => {
        if (!missing(error)) throw error;
        return null;
      });
      if (existing) {
        const markdown = existing.isDirectory() ? await readSkillMarkdown(target, skill.slug).catch(() => null) : null;
        if (markdown !== null) result.existing += 1;
        else issues.push({ entry, reason: "conflict" });
        continue;
      }
      if (!install) continue;
      await mkdir(folder, { recursive: true });
      await mkdir(target);
      created = true;
      for (const name of await readdir(skill.directory)) {
        if (name !== "SKILL.md" && name !== LAUNCH_CATALOG_MARKER)
          await cp(join(skill.directory, name), join(target, name), { recursive: true });
      }
      await writeFile(join(target, "SKILL.md"), text);
      await writeFile(join(target, LAUNCH_CATALOG_MARKER), `${JSON.stringify({ source: "launch-catalog" })}\n`);
      result.installed += 1;
    } catch {
      if (created) await rm(target, { recursive: true, force: true }).catch(() => undefined);
      issues.push({ entry, reason: "copyFailed" });
    }
  }
  result.skipped = issues.length;
  return result;
}
