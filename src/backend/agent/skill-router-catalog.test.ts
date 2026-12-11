import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { listLaunchCatalog } from "../launch-catalog";
import { readSkillFrontmatter } from "../skill-frontmatter";
import { buildRouterIndex, type RouterSkill, routeSkill } from "./skill-router";

// The real launch catalog, read the way the app reads an installed skill folder.
const CATALOG = resolve(import.meta.dirname, "../../../marketplace/production-catalog");

async function skills(): Promise<RouterSkill[]> {
  const listed = await listLaunchCatalog(CATALOG);
  return listed.flatMap((skill): RouterSkill[] => {
    const text = readFileSync(`${skill.directory}/SKILL.md`, "utf8").replace(
      /^(\uFEFF?---\r?\n[\s\S]*?)name:.*$/mu,
      `$1name: ${skill.slug}`,
    );
    const checked = readSkillFrontmatter(text, skill.slug);
    if (checked.problem !== undefined) return [];
    return [
      {
        id: skill.slug,
        slug: skill.slug,
        name: skill.slug,
        description: checked.description,
        ...(checked.manualOnly ? { manualOnly: true } : {}),
        source: "installed",
      },
    ];
  });
}

describe("skill router on the real launch catalog", () => {
  it("never routes a skill that asks not to be picked by the model", async () => {
    const all = await skills();
    const manual = all.filter((skill) => skill.manualOnly);
    expect(manual.length).toBeGreaterThan(0);
    const index = buildRouterIndex(all);
    expect(index.docs.some((doc) => doc.skill.manualOnly)).toBe(false);
    expect(index.docs.length).toBe(all.length - manual.length);
  });

  it("picks test-driven-development, not a principle skill, for a test-first prompt", async () => {
    const decision = routeSkill(buildRouterIndex(await skills()), "write a failing test first then make it pass");
    expect(decision.chosen?.skill.slug).toBe("test-driven-development");
    expect(decision.candidates.some((candidate) => candidate.skill.slug.startsWith("pstack-principle-"))).toBe(false);
  });

  it("still picks accessibility-audit for an accessibility prompt", async () => {
    const decision = routeSkill(buildRouterIndex(await skills()), "audit this page for accessibility");
    expect(decision.chosen?.skill.slug).toBe("accessibility-audit");
  });
});
