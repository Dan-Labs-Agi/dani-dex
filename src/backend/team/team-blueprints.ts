import { TEAM_BLUEPRINT_SCHEMA_VERSION, type TeamBlueprint } from "@openbot/contracts/team-blueprint";
import { z } from "zod";
import brainKeeper from "../../../marketplace/team-blueprints/brain-keeper.json";
import ctoBuildRoast from "../../../marketplace/team-blueprints/cto-build-roast.json";
import fundingOutreachDrafter from "../../../marketplace/team-blueprints/funding-outreach-drafter.json";
import grantApplyAll from "../../../marketplace/team-blueprints/grant-apply-all.json";
import grantsAndCreditsHunt from "../../../marketplace/team-blueprints/grants-and-credits-hunt.json";
import mailSweepReceipt from "../../../marketplace/team-blueprints/mail-sweep-receipt.json";
import moneyHungryDog from "../../../marketplace/team-blueprints/money-hungry-dog.json";
import painPointReply from "../../../marketplace/team-blueprints/pain-point-reply.json";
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
  moneyHungryDog,
  ctoBuildRoast,
  grantApplyAll,
  grantsAndCreditsHunt,
  twinApplications,
  painPointReply,
  mailSweepReceipt,
  brainKeeper,
  fundingOutreachDrafter,
]);
