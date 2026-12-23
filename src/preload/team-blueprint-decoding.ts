import { decodeRecord, requiredBoolean, requiredNumber, requiredString } from "@dani-dex/contracts/ipc-decoding";
import { isString } from "@dani-dex/contracts/runtime-values";
import {
  type InstallTeamBlueprintResult,
  TEAM_BLUEPRINT_SCHEMA_VERSION,
  type TeamBlueprint,
} from "@dani-dex/contracts/team-blueprint";

function list<T>(value: unknown, decode: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid team blueprint list.");
  return value.map(decode);
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every(isString)) throw new Error("Invalid team blueprint text list.");
  return value;
}

function decodeBlueprint(value: unknown): TeamBlueprint {
  const team = decodeRecord(value, "team blueprint");
  if (team.schemaVersion !== TEAM_BLUEPRINT_SCHEMA_VERSION) throw new Error("Invalid team blueprint schema version.");
  const channel = decodeRecord(team.channel, "team blueprint channel");
  const provenance = decodeRecord(team.provenance, "team blueprint provenance");
  return {
    schemaVersion: team.schemaVersion,
    id: requiredString(team, "id"),
    version: requiredString(team, "version"),
    name: requiredString(team, "name"),
    tagline: requiredString(team, "tagline"),
    tags: strings(team.tags),
    agents: list(team.agents, (value) => {
      const agent = decodeRecord(value, "team blueprint agent");
      if (agent.access !== "workspace" && agent.access !== "full") throw new Error("Invalid team blueprint access.");
      return {
        key: requiredString(agent, "key"),
        name: requiredString(agent, "name"),
        title: requiredString(agent, "title"),
        prompt: requiredString(agent, "prompt"),
        avatarSeed: requiredString(agent, "avatarSeed"),
        avatarHue: requiredNumber(agent, "avatarHue"),
        skills: strings(agent.skills),
        access: agent.access,
        computerUse: requiredBoolean(agent, "computerUse"),
      };
    }),
    channel: {
      name: requiredString(channel, "name"),
      instructions: requiredString(channel, "instructions"),
      lead: requiredString(channel, "lead"),
      isolated: requiredBoolean(channel, "isolated"),
    },
    handoffs: list(team.handoffs, (value) => {
      const item = decodeRecord(value, "team blueprint handoff");
      return {
        from: requiredString(item, "from"),
        to: requiredString(item, "to"),
        trigger: requiredString(item, "trigger"),
        artifact: requiredString(item, "artifact"),
        doneWhen: requiredString(item, "doneWhen"),
      };
    }),
    guardrails: strings(team.guardrails),
    inputs: list(team.inputs, (value) => {
      const input = decodeRecord(value, "team blueprint input");
      return {
        key: requiredString(input, "key"),
        label: requiredString(input, "label"),
        ...(input.example === undefined ? {} : { example: requiredString(input, "example") }),
      };
    }),
    firstBrief: requiredString(team, "firstBrief"),
    provenance: { source: requiredString(provenance, "source"), proven: requiredString(provenance, "proven") },
  };
}

export function decodeTeamBlueprints(value: unknown): TeamBlueprint[] {
  return list(value, decodeBlueprint);
}

export function decodeTeamBlueprintInstall(value: unknown): InstallTeamBlueprintResult {
  const result = decodeRecord(value, "installed team blueprint");
  const channelId = requiredString(result, "channelId");
  const channelName = requiredString(result, "channelName");
  const agentIds = strings(result.agentIds);
  if (!channelId || !channelName || !agentIds.length || agentIds.includes(""))
    throw new Error("Invalid team blueprint install result.");
  return { channelId, channelName, agentIds };
}
