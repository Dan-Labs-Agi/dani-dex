import {
  type AgentTemplateSnapshot,
  type AvatarHue,
  agentTemplateSnapshotProblem,
  isAgentTemplateRoutine,
  isAvatarHue,
  isSkillCategory,
  type MarketplaceAgentSkill,
  type SkillCategory,
} from "@openbot/contracts/ipc";
import founderChiefOfStaffBot from "../../marketplace/bot-templates/founder-chief-of-staff-bot.json";
import fundraisingScoutBot from "../../marketplace/bot-templates/fundraising-scout-bot.json";
import gtmContentBot from "../../marketplace/bot-templates/gtm-content-bot.json";
import revopsSpendBot from "../../marketplace/bot-templates/revops-spend-bot.json";
import sdrProspectingBot from "../../marketplace/bot-templates/sdr-prospecting-bot.json";
import supportTriageBot from "../../marketplace/bot-templates/support-triage-bot.json";

export interface BotTemplate {
  version: number;
  slug: string;
  name: string;
  title: string;
  description: string;
  category: SkillCategory;
  avatarSeed: string;
  avatarHue: AvatarHue;
  skills: readonly string[];
  routines: AgentTemplateSnapshot["routines"];
}

export const BOT_TEMPLATES = [
  sdrProspectingBot,
  gtmContentBot,
  fundraisingScoutBot,
  supportTriageBot,
  revopsSpendBot,
  founderChiefOfStaffBot,
].map((template): BotTemplate => {
  const { avatarHue, category, slug, version } = template;
  if (version !== 1 || !isAvatarHue(avatarHue) || !isSkillCategory(category))
    throw new Error(`Invalid bot template: ${slug}.`);
  const routines = template.routines.map((routine) => {
    if (!isAgentTemplateRoutine(routine)) throw new Error(`Invalid routine for bot template: ${slug}.`);
    return routine;
  });
  return { ...template, avatarHue, category, routines };
});

export function botTemplateSnapshot(
  template: Omit<BotTemplate, "category" | "version">,
  skills: readonly MarketplaceAgentSkill[],
): AgentTemplateSnapshot {
  const snapshot: AgentTemplateSnapshot = {
    name: template.name,
    title: template.title,
    description: template.description,
    avatarSeed: template.avatarSeed,
    avatarHue: template.avatarHue,
    skills: template.skills.map((slug) => {
      const skill = skills.find((candidate) => candidate.slug === slug);
      if (!skill) throw new Error(`Agent ${template.slug} references unknown skill ${slug}.`);
      const { skillId, versionId, name, version } = skill;
      return { kind: "marketplace", skillId, versionId, slug, name, version };
    }),
    routines: template.routines,
  };
  const problem = agentTemplateSnapshotProblem(snapshot);
  if (problem) throw new Error(`Agent ${template.slug} has an invalid snapshot: ${problem.kind}.`);
  return snapshot;
}
