import { TEAM_BLUEPRINT_SCHEMA_VERSION, type TeamBlueprint } from "@dani-dex/contracts/team-blueprint";
import { z } from "zod";
import brainKeeper from "../../../marketplace/team-blueprints/brain-keeper.json";
import businessCrew from "../../../marketplace/team-blueprints/business-crew.json";
import competitiveIntelligenceWatch from "../../../marketplace/team-blueprints/competitive-intelligence-watch.json";
import contentDistributionEngine from "../../../marketplace/team-blueprints/content-distribution-engine.json";
import ctoBuildRoast from "../../../marketplace/team-blueprints/cto-build-roast.json";
import customerOnboardingSuccessCrew from "../../../marketplace/team-blueprints/customer-onboarding-success-crew.json";
import customerSupportTriage from "../../../marketplace/team-blueprints/customer-support-triage.json";
import devCrew from "../../../marketplace/team-blueprints/dev-crew.json";
import engineeringHiringLoop from "../../../marketplace/team-blueprints/engineering-hiring-loop.json";
import enterpriseAccountDealRoom from "../../../marketplace/team-blueprints/enterprise-account-deal-room.json";
import executiveOpsChiefDesk from "../../../marketplace/team-blueprints/executive-ops-chief-desk.json";
import financeSpendOps from "../../../marketplace/team-blueprints/finance-spend-ops.json";
import fundingOutreachDrafter from "../../../marketplace/team-blueprints/funding-outreach-drafter.json";
import fundraisingPipelineCrew from "../../../marketplace/team-blueprints/fundraising-pipeline-crew.json";
import grantApplyAll from "../../../marketplace/team-blueprints/grant-apply-all.json";
import grantsAndCreditsHunt from "../../../marketplace/team-blueprints/grants-and-credits-hunt.json";
import gtmLaunchWarRoom from "../../../marketplace/team-blueprints/gtm-launch-war-room.json";
import hiringRecruitingDesk from "../../../marketplace/team-blueprints/hiring-recruiting-desk.json";
import inboundLeadQualificationDesk from "../../../marketplace/team-blueprints/inbound-lead-qualification-desk.json";
import investorRelationsBoardPack from "../../../marketplace/team-blueprints/investor-relations-board-pack.json";
import lifeAdminCrew from "../../../marketplace/team-blueprints/life-admin-crew.json";
import mailSweepReceipt from "../../../marketplace/team-blueprints/mail-sweep-receipt.json";
import moneyHungryDog from "../../../marketplace/team-blueprints/money-hungry-dog.json";
import paidGrowthPerformanceTeam from "../../../marketplace/team-blueprints/paid-growth-performance-team.json";
import painPointReply from "../../../marketplace/team-blueprints/pain-point-reply.json";
import productLaunchReleaseCrew from "../../../marketplace/team-blueprints/product-launch-release-crew.json";
import researchCrew from "../../../marketplace/team-blueprints/research-crew.json";
import salesOutboundEngine from "../../../marketplace/team-blueprints/sales-outbound-engine.json";
import securityComplianceReviewTeam from "../../../marketplace/team-blueprints/security-compliance-review-team.json";
import seoOrganicGrowthDesk from "../../../marketplace/team-blueprints/seo-organic-growth-desk.json";
import twinApplications from "../../../marketplace/team-blueprints/twin-applications.json";

const bundledBlueprints = z.array(
  z.looseObject({
    schemaVersion: z.literal(TEAM_BLUEPRINT_SCHEMA_VERSION),
    id: z.string(),
    version: z.string(),
    name: z.string(),
    tagline: z.string(),
    tags: z.array(z.string()),
    agents: z.array(
      z.looseObject({
        key: z.string(),
        name: z.string(),
        title: z.string(),
        prompt: z.string(),
        avatarSeed: z.string(),
        avatarHue: z.number(),
        skills: z.array(z.string()),
        access: z.enum(["workspace", "full"]),
        computerUse: z.boolean(),
        schedule: z
          .looseObject({
            cadence: z.enum(["hourly", "daily", "weekdays", "weekly"]),
            at: z.string().optional(),
            weekday: z.number().optional(),
            task: z.string(),
          })
          .optional(),
      }),
    ),
    channel: z.looseObject({
      name: z.string(),
      instructions: z.string(),
      lead: z.string(),
      isolated: z.boolean(),
    }),
    handoffs: z.array(
      z.looseObject({
        from: z.string(),
        to: z.string(),
        trigger: z.string(),
        artifact: z.string(),
        doneWhen: z.string(),
      }),
    ),
    guardrails: z.array(z.string()),
    inputs: z.array(z.looseObject({ key: z.string(), label: z.string(), example: z.string().exactOptional() })),
    firstBrief: z.string(),
    provenance: z.looseObject({ source: z.string(), proven: z.string() }),
  }),
);

/** The blueprints that ship with the app. A test holds each one to the validator and the real skill catalog. */
export const TEAM_BLUEPRINTS: readonly TeamBlueprint[] = bundledBlueprints.parse([
  businessCrew,
  devCrew,
  researchCrew,
  lifeAdminCrew,
  moneyHungryDog,
  ctoBuildRoast,
  grantApplyAll,
  grantsAndCreditsHunt,
  twinApplications,
  painPointReply,
  mailSweepReceipt,
  brainKeeper,
  fundingOutreachDrafter,
  salesOutboundEngine,
  gtmLaunchWarRoom,
  fundraisingPipelineCrew,
  customerSupportTriage,
  hiringRecruitingDesk,
  financeSpendOps,
  contentDistributionEngine,
  paidGrowthPerformanceTeam,
  seoOrganicGrowthDesk,
  enterpriseAccountDealRoom,
  inboundLeadQualificationDesk,
  investorRelationsBoardPack,
  customerOnboardingSuccessCrew,
  productLaunchReleaseCrew,
  executiveOpsChiefDesk,
  competitiveIntelligenceWatch,
  engineeringHiringLoop,
  securityComplianceReviewTeam,
]);
