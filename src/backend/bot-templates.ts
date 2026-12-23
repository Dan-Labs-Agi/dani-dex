import {
  type AgentTemplateSnapshot,
  type AvatarHue,
  agentTemplateSnapshotProblem,
  isAgentTemplateRoutine,
  isAvatarHue,
  isSkillCategory,
  type MarketplaceAgentSkill,
  type SkillCategory,
} from "@dani-dex/contracts/ipc";
import competitiveIntelBot from "../../marketplace/bot-templates/competitive-intel-bot.json";
import customerSuccessManagerBot from "../../marketplace/bot-templates/customer-success-manager-bot.json";
import enterpriseAePrepBot from "../../marketplace/bot-templates/enterprise-ae-prep-bot.json";
import founderChiefOfStaffBot from "../../marketplace/bot-templates/founder-chief-of-staff-bot.json";
import fundraisingScoutBot from "../../marketplace/bot-templates/fundraising-scout-bot.json";
import gtmContentBot from "../../marketplace/bot-templates/gtm-content-bot.json";
import inboundSdrQualifierBot from "../../marketplace/bot-templates/inbound-sdr-qualifier-bot.json";
import investorUpdateWriterBot from "../../marketplace/bot-templates/investor-update-writer-bot.json";
import operationsPlannerBot from "../../marketplace/bot-templates/operations-planner-bot.json";
import paidCampaignAnalystBot from "../../marketplace/bot-templates/paid-campaign-analyst-bot.json";
import productLaunchManagerBot from "../../marketplace/bot-templates/product-launch-manager-bot.json";
import revopsSpendBot from "../../marketplace/bot-templates/revops-spend-bot.json";
import sdrProspectingBot from "../../marketplace/bot-templates/sdr-prospecting-bot.json";
import securityReviewerBot from "../../marketplace/bot-templates/security-reviewer-bot.json";
import seoContentStrategistBot from "../../marketplace/bot-templates/seo-content-strategist-bot.json";
import socialDistributionBot from "../../marketplace/bot-templates/social-distribution-bot.json";
import supportTriageBot from "../../marketplace/bot-templates/support-triage-bot.json";
import technicalRecruiterBot from "../../marketplace/bot-templates/technical-recruiter-bot.json";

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
  socialDistributionBot,
  seoContentStrategistBot,
  paidCampaignAnalystBot,
  enterpriseAePrepBot,
  inboundSdrQualifierBot,
  investorUpdateWriterBot,
  customerSuccessManagerBot,
  technicalRecruiterBot,
  productLaunchManagerBot,
  competitiveIntelBot,
  securityReviewerBot,
  operationsPlannerBot,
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
