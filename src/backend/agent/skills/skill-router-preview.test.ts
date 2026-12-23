import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { listLaunchCatalog } from "../../providers/launch-catalog";
import { previewSkillRoute } from "./skill-router-preview";

const CATALOG = resolve(import.meta.dirname, "../../../../marketplace/production-catalog");

async function realSkills() {
  const listed = await listLaunchCatalog(CATALOG);
  return listed.flatMap((skill) => {
    const front = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/u.exec(readFileSync(`${skill.directory}/SKILL.md`, "utf8"))?.[1];
    const meta = front ? parseYaml(front) : null;
    return isDynamicRecord(meta) && typeof meta.description === "string"
      ? [{ slug: skill.slug, description: meta.description.trim() }]
      : [];
  });
}

describe("previewSkillRoute", () => {
  it("scores the real launch catalog and returns ranked candidates", async () => {
    const skills = await realSkills();
    const preview = previewSkillRoute(skills, "write a failing test first, then make it pass (red green refactor)");
    expect(preview.skillCount).toBe(skills.length);
    expect(preview.candidates.length).toBeGreaterThan(0);
    expect(preview.candidates[0]?.score).toBeGreaterThanOrEqual(preview.candidates.at(-1)?.score ?? 0);
  });

  it("declines an empty prompt and an unrelated one", async () => {
    const skills = await realSkills();
    expect(previewSkillRoute(skills, "   ").declined).toBe("empty");
    expect(previewSkillRoute(skills, "zzqx wibble").chosen).toBeNull();
  });
});
