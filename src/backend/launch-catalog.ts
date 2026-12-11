import { cp, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { LaunchCatalogResult } from "@openbot/contracts/ipc";
import { readSkillFrontmatter } from "./skill-frontmatter";

/** Written into each skill folder this module copies, so a later run knows the folder is its own. */
export const LAUNCH_CATALOG_MARKER = ".dani-launch-catalog.json";
const MAX_SKILL_FILE_BYTES = 256 * 1024;
/** The app reads at most this many skill folders from the shared skills folder. */
const MAX_SKILL_FOLDERS = 200;
const SKIPPED_FOLDERS = new Set(["references", "scripts", "node_modules", "assets"]);

export interface LaunchCatalogSkill {
  slug: string;
  directory: string;
}

async function walk(directory: string, found: string[]): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  if (entries.some((entry) => entry.isFile() && entry.name === "SKILL.md")) found.push(directory);
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.name.startsWith(".") && !SKIPPED_FOLDERS.has(entry.name))
      await walk(join(directory, entry.name), found);
  }
}

/** The skills of the catalog: the team's own first, then the bundles. One skill per slug. */
export async function listLaunchCatalog(root: string): Promise<LaunchCatalogSkill[]> {
  const directories: string[] = [];
  await walk(join(root, "skills"), directories);
  await walk(join(root, "bundles"), directories);
  const seen = new Set<string>();
  const skills: LaunchCatalogSkill[] = [];
  for (const directory of directories) {
    const name = directory.split(sep).at(-1) ?? "";
    const inPstack = relative(root, directory).split(sep).slice(0, 2).join("/") === "bundles/pstack";
    const slug = inPstack ? `pstack-${name}` : name;
    if (!/^[a-z0-9][a-z0-9._-]{0,127}$/u.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    skills.push({ slug, directory });
  }
  return skills;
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

async function skillFolderCount(folder: string): Promise<number> {
  const names = await readdir(folder).catch(() => []);
  let count = 0;
  for (const name of names) {
    if (name.startsWith(".")) continue;
    if (
      await stat(join(folder, name, "SKILL.md")).then(
        (file) => file.isFile(),
        () => false,
      )
    )
      count += 1;
  }
  return count;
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
  const skills = (await listLaunchCatalog(root)).filter((skill) => only === undefined || only.has(skill.slug));
  const result: LaunchCatalogResult = { total: 0, installed: 0, existing: 0, skipped: 0, folder };
  let folders = await skillFolderCount(folder);
  for (const skill of skills) {
    const source = join(skill.directory, "SKILL.md");
    const size = await stat(source).then(
      (file) => file.size,
      () => null,
    );
    const text = size === null || size > MAX_SKILL_FILE_BYTES ? null : await readFile(source, "utf8");
    const checked = text === null ? null : readSkillFrontmatter(withSlugName(text, skill.slug), skill.slug);
    // The same checks the app runs when it reads the folder, so nothing is installed that would be hidden.
    if (text === null || checked === null || checked.problem !== undefined) {
      result.skipped += 1;
      continue;
    }
    result.total += 1;
    const target = join(folder, skill.slug);
    if (
      await stat(target).then(
        () => true,
        () => false,
      )
    ) {
      result.existing += 1;
      continue;
    }
    if (!install) continue;
    if (folders >= MAX_SKILL_FOLDERS) {
      result.skipped += 1;
      result.total -= 1;
      continue;
    }
    await mkdir(folder, { recursive: true });
    await cp(skill.directory, target, { recursive: true, errorOnExist: true, force: false });
    await writeFile(join(target, "SKILL.md"), withSlugName(text, skill.slug));
    await writeFile(join(target, LAUNCH_CATALOG_MARKER), `${JSON.stringify({ source: "launch-catalog" })}\n`);
    folders += 1;
    result.installed += 1;
  }
  return result;
}
