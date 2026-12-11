import type { TeamBlueprint } from "@openbot/contracts/team-blueprint";
import grantApplyAll from "../../marketplace/team-blueprints/grant-apply-all.json";
import grantsAndCreditsHunt from "../../marketplace/team-blueprints/grants-and-credits-hunt.json";
import twinApplications from "../../marketplace/team-blueprints/twin-applications.json";
import painPointReply from "../../marketplace/team-blueprints/pain-point-reply.json";
import mailSweepReceipt from "../../marketplace/team-blueprints/mail-sweep-receipt.json";
import fundingOutreachDrafter from "../../marketplace/team-blueprints/funding-outreach-drafter.json";
import brainKeeper from "../../marketplace/team-blueprints/brain-keeper.json";
import ctoBuildRoast from "../../marketplace/team-blueprints/cto-build-roast.json";
import moneyHungryDog from "../../marketplace/team-blueprints/money-hungry-dog.json";

/** The blueprints that ship with the app. A test holds each one to the validator and the real skill catalog. */
export const TEAM_BLUEPRINTS: readonly TeamBlueprint[] = [
  moneyHungryDog as TeamBlueprint,
  ctoBuildRoast as TeamBlueprint,
  grantApplyAll as TeamBlueprint,
  grantsAndCreditsHunt as TeamBlueprint,
  twinApplications as TeamBlueprint,
  painPointReply as TeamBlueprint,
  mailSweepReceipt as TeamBlueprint,
  brainKeeper as TeamBlueprint,
  fundingOutreachDrafter as TeamBlueprint,
];
