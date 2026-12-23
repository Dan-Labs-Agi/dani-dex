import type { RouterSkillEntry, SkillRoutePreview } from "@dani-dex/contracts/ipc";
import { buildRouterIndex, type RouterCandidate, routeSkill } from "./skill-router";

function entry(candidate: RouterCandidate) {
  return {
    slug: candidate.skill.slug,
    description: candidate.skill.description,
    score: candidate.score,
    matched: candidate.matched,
  };
}

/** What the router would pick for a prompt. Same scorer the chat turn uses, so this is a true preview. */
export function previewSkillRoute(skills: readonly RouterSkillEntry[], prompt: string): SkillRoutePreview {
  const index = buildRouterIndex(
    skills.map((skill) => ({
      id: skill.slug,
      slug: skill.slug,
      name: skill.slug,
      description: skill.description,
      ...(skill.manualOnly ? { manualOnly: true } : {}),
      source: "installed",
    })),
  );
  const decision = routeSkill(index, prompt, { limit: 8, installed: new Set(skills.map((skill) => skill.slug)) });
  return {
    skillCount: skills.length,
    chosen: decision.chosen ? entry(decision.chosen) : null,
    candidates: decision.candidates.map(entry),
    ...(decision.declined === undefined ? {} : { declined: decision.declined }),
  };
}
