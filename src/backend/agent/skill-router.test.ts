import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { buildRouterIndex, type RouterSkill, routedSkillLine, routeSkill, tokens } from "./skill-router";

// The index is built from the team's real launch catalog in this repository, not from invented skills.
const CATALOG = resolve(import.meta.dirname, "../../../marketplace/production-catalog");

function skillFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "references" || entry.name === "scripts" ? [] : skillFiles(path);
    return entry.name === "SKILL.md" ? [path] : [];
  });
}

function catalogSkills(): RouterSkill[] {
  return skillFiles(CATALOG).flatMap((file): RouterSkill[] => {
    const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/u.exec(readFileSync(file, "utf8"))?.[1];
    const meta = frontmatter ? (parseYaml(frontmatter) as Record<string, unknown>) : null;
    if (!meta || typeof meta.description !== "string") return [];
    const slug = file.split("/").at(-2) ?? "";
    return [
      {
        id: file,
        slug,
        name: typeof meta.name === "string" ? meta.name : slug,
        description: meta.description.trim(),
        ...(typeof meta.domain === "string" ? { category: meta.domain } : {}),
        tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
        source: "catalog",
      },
    ];
  });
}

const skills = catalogSkills();
const index = buildRouterIndex(skills);
const pick = (prompt: string) => routeSkill(index, prompt).chosen?.skill.slug ?? null;

const skillsForPath: RouterSkill[] = [
  { id: "bug-triage", slug: "bug-triage", name: "Bug triage", description: "Triage a bug report: reproduce, rank severity, find the owner.", source: "installed" },
];

describe("skill router on the launch catalog", () => {
  it("indexes the real catalog", () => {
    expect(skills.length).toBeGreaterThan(100);
  });

  it.each([
    ["write a reply to an angry customer support ticket", "support-reply"],
    ["make my text sound less like AI wrote it", "humanizer"],
    ["test my REST API for security vulnerabilities", "conducting-api-security-testing"],
    ["plan the project timeline and milestones", "project-plan"],
    ["find recurring charges in my bank statement", "recurring-charges"],
    ["audit my website for accessibility issues before release", "accessibility-audit"],
  ])("routes %s to %s", (prompt, slug) => {
    expect(pick(prompt)).toBe(slug);
  });

  it("routes nothing for small talk", () => {
    const decision = routeSkill(index, "hello how are you");
    expect(decision.chosen).toBeNull();
    expect(decision.declined).toBe("no-match");
  });

  it("routes nothing for an empty prompt", () => {
    expect(routeSkill(index, "   ").declined).toBe("empty");
  });

  it("never routes a skill the user blocked", () => {
    const first = routeSkill(index, "write a reply to an angry customer support ticket").chosen;
    const decision = routeSkill(index, "write a reply to an angry customer support ticket", {
      blocked: new Set([first?.skill.id ?? ""]),
    });
    expect(decision.chosen).toBeNull();
    expect(decision.declined).toBe("blocked");
  });

  it("a recorded wrong pick lowers that skill", () => {
    const prompt = "write a reply to an angry customer support ticket";
    const first = routeSkill(index, prompt).chosen;
    const after = routeSkill(index, prompt, { penalties: new Map([[first?.skill.id ?? "", 1000]]) });
    expect(after.candidates.some((c) => c.skill.id === first?.skill.id)).toBe(false);
  });

  it("returns the words that matched and names the skill in the turn line", () => {
    const chosen = routeSkill(index, "find recurring charges in my bank statement").chosen;
    expect(chosen?.matched).toContain("recurring");
    expect(routedSkillLine(chosen as NonNullable<typeof chosen>)).toContain('"recurring-charges"');
  });

  it("points the harness at the SKILL.md on disk instead of its own skill index", () => {
    // The score has to be able to reach the threshold, and one document alone cannot: the term weight
    // depends on how many skills the index holds. So the catalog stays and the chosen skill gets a path.
    const bugTriage = skills.find((skill) => skill.slug === "bug-triage") ?? skillsForPath[0];
    const withPath = buildRouterIndex([
      ...skills.filter((skill) => skill.id !== bugTriage?.id),
      { ...bugTriage, location: "~/.agents/skills/bug-triage/" } as RouterSkill,
    ]);
    const chosen = routeSkill(withPath, "triage this bug report").chosen;
    const line = routedSkillLine(chosen as NonNullable<typeof chosen>);
    expect(line).toContain("~/.agents/skills/bug-triage/SKILL.md");
    expect(line).toContain("Do not use skill_view");
  });

  it("stems plain word forms the same way", () => {
    expect(tokens("auditing audits audited")).toEqual(tokens("audit audit audit"));
  });

  it("ignores bare numbers and generic words like number, line and count", () => {
    expect(tokens("Count from 1 to 40, one number per line")).toEqual([]);
  });

  it("routes a trivial prompt to no skill", () => {
    for (const prompt of [
      "Reply with just the word ok.",
      "ok",
      "reply ok",
      "say hi",
      "Count from 1 to 40, one number per line",
      "count to 10",
    ])
      expect(routeSkill(index, prompt).chosen).toBeNull();
  });
});
