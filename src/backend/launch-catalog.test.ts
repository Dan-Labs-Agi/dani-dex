import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { previewSkillRoute } from "./agent/skill-router-preview";
import { listHomeSkills } from "./home-skills";
import { installLaunchCatalog, listLaunchCatalog, withSlugName } from "./launch-catalog";
import { readSkillFrontmatter } from "./skill-frontmatter";

// The real launch catalog of this repository, installed into a temporary skills folder.
const CATALOG = resolve(import.meta.dirname, "../../marketplace/production-catalog");
const folders: string[] = [];
afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});
async function temporary(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "launch-catalog-"));
  folders.push(folder);
  return join(folder, "skills");
}

async function writeSkill(root: string, path: string, description = "Review a document."): Promise<void> {
  const folder = join(root, path);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "SKILL.md"), `---\nname: Example\ndescription: ${description}\n---\n`);
}

describe("launch catalog", () => {
  it("lists one skill per slug", async () => {
    const skills = await listLaunchCatalog(CATALOG);
    expect(skills.length).toBeGreaterThan(100);
    expect(new Set(skills.map((skill) => skill.slug)).size).toBe(skills.length);
    expect(skills.some((skill) => skill.slug.startsWith("pstack-"))).toBe(true);
  });

  it("a look changes nothing", async () => {
    const folder = await temporary();
    const status = await installLaunchCatalog(CATALOG, folder, false);
    expect(status.installed).toBe(0);
    expect(status.total).toBeGreaterThan(100);
    expect(await readdir(folder).catch(() => [])).toEqual([]);
  });

  it("installs skills the app accepts, and a second run adds nothing", async () => {
    const folder = await temporary();
    const first = await installLaunchCatalog(CATALOG, folder, true);
    expect(first.installed).toBeGreaterThan(100);
    expect(first.installed).toBe(first.total);
    for (const slug of await readdir(folder)) {
      const text = await readFile(join(folder, slug, "SKILL.md"), "utf8");
      expect(readSkillFrontmatter(text, slug).problem, slug).toBeUndefined();
    }
    const second = await installLaunchCatalog(CATALOG, folder, true);
    expect(second.installed).toBe(0);
    expect(second.existing).toBe(first.installed);
  });

  it("installs only the slugs it is asked for", async () => {
    const folder = await temporary();
    const result = await installLaunchCatalog(CATALOG, folder, true, new Set(["credits-triage", "outreach-draft"]));
    expect(result.installed).toBe(2);
    expect((await readdir(folder)).sort()).toEqual(["credits-triage", "outreach-draft"]);
    const again = await installLaunchCatalog(CATALOG, folder, true, new Set(["credits-triage"]));
    expect(again).toMatchObject({ installed: 0, existing: 1 });
  });

  it("imports, discovers and routes skills beyond the former folder limit", async () => {
    const root = await temporary();
    const folder = await temporary();
    const slugs = Array.from({ length: 500 }, (_, index) => `skill-${String(index).padStart(3, "0")}`);
    for (const slug of slugs)
      await writeSkill(
        root,
        `skills/${slug}`,
        slug === "skill-499" ? "Calibrate a hyperspectral spectrometer." : undefined,
      );
    const result = await installLaunchCatalog(root, folder, true);
    expect(result).toMatchObject({ total: 500, installed: 500, skipped: 0, issues: [] });
    const skills = await Effect.runPromise(listHomeSkills(folder));
    expect(skills.map(({ slug }) => slug)).toEqual(slugs);
    expect(previewSkillRoute(skills, "Calibrate a hyperspectral spectrometer").chosen?.slug).toBe("skill-499");
    expect(await installLaunchCatalog(root, folder, true)).toMatchObject({ installed: 0, existing: 500, skipped: 0 });
  });

  it("reports conflicting, invalid and duplicate entries while importing the rest", async () => {
    const root = await temporary();
    const folder = await temporary();
    await writeSkill(root, "skills/valid");
    await writeSkill(root, "bundles/valid");
    await writeSkill(root, "skills/invalid", "");
    await writeSkill(root, "skills/conflict");
    await mkdir(folder);
    await writeFile(join(folder, "conflict"), "keep this file");

    const result = await installLaunchCatalog(root, folder, true);
    expect(result).toMatchObject({ total: 2, installed: 1, existing: 0, skipped: 3 });
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { entry: join("bundles", "valid"), reason: "duplicate" },
        { entry: join("skills", "invalid"), reason: "invalid" },
        { entry: join("skills", "conflict"), reason: "conflict" },
      ]),
    );
    expect(await readFile(join(folder, "conflict"), "utf8")).toBe("keep this file");
    expect((await installLaunchCatalog(root, folder, true, new Set(["absent"]))).issues).toEqual([
      { entry: "absent", reason: "missing" },
    ]);
  });

  it("reports a filesystem failure instead of throwing or counting a skill as installed", async () => {
    const root = await temporary();
    const folder = await temporary();
    await writeSkill(root, "skills/valid");
    await writeFile(folder, "not a directory");
    expect(await installLaunchCatalog(root, folder, true)).toMatchObject({
      total: 1,
      installed: 0,
      existing: 0,
      skipped: 1,
      issues: [{ entry: join("skills", "valid"), reason: "copyFailed" }],
    });
  });

  it("sets the name to the slug and keeps the rest", () => {
    const text = '---\nname: "Accessibility Audit"\ndescription: "Audit a page."\n---\n\n# Body\n';
    const edited = withSlugName(text, "accessibility-audit");
    expect(edited).toContain("name: accessibility-audit");
    expect(edited).toContain('description: "Audit a page."');
    expect(edited.endsWith("# Body\n")).toBe(true);
  });
});
