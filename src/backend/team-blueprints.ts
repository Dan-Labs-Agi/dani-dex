import { TEAM_BLUEPRINT_SCHEMA_VERSION, type TeamBlueprint } from "@openbot/contracts/team-blueprint";
import brainKeeper from "../../marketplace/team-blueprints/brain-keeper.json";
import ctoBuildRoast from "../../marketplace/team-blueprints/cto-build-roast.json";
import customerSupportTriage from "../../marketplace/team-blueprints/customer-support-triage.json";
import financeSpendOps from "../../marketplace/team-blueprints/finance-spend-ops.json";
import fundingOutreachDrafter from "../../marketplace/team-blueprints/funding-outreach-drafter.json";
import fundraisingPipelineCrew from "../../marketplace/team-blueprints/fundraising-pipeline-crew.json";
import grantApplyAll from "../../marketplace/team-blueprints/grant-apply-all.json";
import grantsAndCreditsHunt from "../../marketplace/team-blueprints/grants-and-credits-hunt.json";
import gtmLaunchWarRoom from "../../marketplace/team-blueprints/gtm-launch-war-room.json";
import hiringRecruitingDesk from "../../marketplace/team-blueprints/hiring-recruiting-desk.json";
import mailSweepReceipt from "../../marketplace/team-blueprints/mail-sweep-receipt.json";
import moneyHungryDog from "../../marketplace/team-blueprints/money-hungry-dog.json";
import painPointReply from "../../marketplace/team-blueprints/pain-point-reply.json";
import salesOutboundEngine from "../../marketplace/team-blueprints/sales-outbound-engine.json";
import twinApplications from "../../marketplace/team-blueprints/twin-applications.json";

/** The blueprints that ship with the app. A test holds each one to the validator and the real skill catalog. */
export const TEAM_BLUEPRINTS: readonly TeamBlueprint[] = [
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
].map((blueprint): TeamBlueprint => {
  const { schemaVersion, id } = blueprint;
  if (schemaVersion !== TEAM_BLUEPRINT_SCHEMA_VERSION) throw new Error(`Unsupported team blueprint version: ${id}.`);
  return {
    ...blueprint,
    schemaVersion,
    agents: blueprint.agents.map((agent) => {
      const { access } = agent;
      if (access !== "workspace" && access !== "full") throw new Error(`Invalid access for ${id}/${agent.key}.`);
      return { ...agent, access };
    }),
  };
});
