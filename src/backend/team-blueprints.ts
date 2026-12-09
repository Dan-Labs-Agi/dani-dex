import type { TeamBlueprint } from "@openbot/contracts/team-blueprint";
import ctoBuildRoast from "../../marketplace/team-blueprints/cto-build-roast.json";
import moneyHungryDog from "../../marketplace/team-blueprints/money-hungry-dog.json";

/** The blueprints that ship with the app. A test holds each one to the validator and the real skill catalog. */
export const TEAM_BLUEPRINTS: readonly TeamBlueprint[] = [moneyHungryDog as TeamBlueprint, ctoBuildRoast as TeamBlueprint];
