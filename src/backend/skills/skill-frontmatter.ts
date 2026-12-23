import { SKILL_DESCRIPTION_MAX_LENGTH } from "@dani-dex/contracts/ipc";
import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";
import { parse as parseYaml } from "yaml";

export type SkillFrontmatterProblem =
  | "frontmatterMissing"
  | "frontmatterInvalid"
  | "descriptionLength"
  | "nameMismatch";

export function readSkillFrontmatter(
  text: string,
  slug: string,
):
  | { description: string; manualOnly?: boolean; problem?: undefined }
  | { description?: string; problem: SkillFrontmatterProblem } {
  const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(text)?.[1];
  if (frontmatter === undefined) return { problem: "frontmatterMissing" };
  let metadata: unknown;
  try {
    metadata = parseYaml(frontmatter);
  } catch {
    return { problem: "frontmatterInvalid" };
  }
  if (!isDynamicRecord(metadata)) return { problem: "frontmatterInvalid" };
  const description = isString(metadata.description) ? metadata.description.trim() : "";
  if (!description || description.length > SKILL_DESCRIPTION_MAX_LENGTH) return { problem: "descriptionLength" };
  if (metadata.name !== slug) return { description, problem: "nameMismatch" };
  // A skill that says "disable-model-invocation" is for the user to call by name, never for the router to pick.
  return metadata["disable-model-invocation"] === true ? { description, manualOnly: true } : { description };
}
