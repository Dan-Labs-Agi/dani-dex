import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { buildRouterIndex, type RouterSkill, routedSkillLine, routeSkill, tokens } from "./skill-router";

// The index is built from the team's real launch catalog in this repository, not from invented skills.
const CATALOG = resolve(import.meta.dirname, "../../../../marketplace/production-catalog");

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
    const meta = frontmatter ? parseYaml(frontmatter) : null;
    if (!isDynamicRecord(meta) || typeof meta.description !== "string") return [];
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

const skillForPath: RouterSkill = {
  id: "bug-triage",
  slug: "bug-triage",
  name: "Bug triage",
  description: "Triage a bug report: reproduce, rank severity, find the owner.",
  source: "installed",
};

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
    if (!chosen) throw new Error("Expected a recurring charges skill");
    expect(routedSkillLine(chosen)).toContain('"recurring-charges"');
  });

  it("points the harness at the SKILL.md on disk instead of its own skill index", () => {
    const withPath = buildRouterIndex([{ ...skillForPath, location: "~/.agents/skills/bug-triage/" }]);
    const chosen = routeSkill(withPath, "triage this bug report", { threshold: 0.5 }).chosen;
    if (!chosen) throw new Error("Expected an installed bug triage skill");
    const line = routedSkillLine(chosen);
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

// A question about the assistant itself is not a skill's job. On build five every one of these routed to
// seed-coach, and the routed turn made the model answer about the skill ("Pitch Coach: drills investor
// questions…") or spend the whole reply on the router's file-read instruction ("Reading the skill file now.").
describe("skill router on questions about the assistant itself", () => {
  it.each([
    "List your capabilities in one line.",
    "Which model is answering this message?",
    "What model are you running on right now?",
    "What can you do?",
    "Who are you?",
    "What are your capabilities?",
    "Tell me your features in one sentence.",
  ])("routes %j to no skill", (prompt) => {
    expect(routeSkill(index, prompt).chosen).toBeNull();
  });

  it("still routes a request that names work, even when it mentions the assistant", () => {
    expect(pick("prep me for the investor call with maya chen")).toBe("seed-coach");
    expect(pick("what can you do on my investor call, drill me on the hard questions")).toBe("seed-coach");
  });
});
