import { randomUUID } from "node:crypto";
import { isAvatarHue } from "@dani-dex/contracts/ipc";
import type { InstallTeamBlueprintInput } from "@dani-dex/contracts/team-blueprint";
import { sourceText } from "@dani-dex/i18n/source";
import type { AgentService } from "../../backend/agent/agent-service";
import { runCauseEffect } from "../../backend/effect-boundary";
import { installLaunchCatalog, listLaunchCatalog } from "../../backend/providers/launch-catalog";
import { homeSkillRoot } from "../../backend/skills/home-skills";
import { fillInputs, installTeam, memberDescription } from "../../backend/team/team-blueprint";
import { TEAM_BLUEPRINTS } from "../../backend/team/team-blueprints";
import { launchCatalogRoot } from "./app-handlers";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import { routineForMember } from "./team-blueprint-routine";
import { isObject, requireString } from "./validation";

interface TeamBlueprintIpcDependencies {
  service: AgentService;
  channelActor: () => { id: string; name: string };
}

function parseInstall(input: unknown): InstallTeamBlueprintInput {
  if (!isObject(input) || !isObject(input.inputs)) throw new Error("Invalid team blueprint install request.");
  const id = requireString(input.id, "Blueprint id", 80);
  const entries = Object.entries(input.inputs);
  if (entries.length > 32) throw new Error("Too many blueprint inputs.");
  const inputs = entries.map(([key, value]): [string, string] => {
    if (!/^[a-z][a-z0-9-]{0,59}$/.test(key) || typeof value !== "string" || value.length > 400)
      throw new Error("Invalid team blueprint input.");
    return [key, value];
  });
  return { id, inputs: Object.fromEntries(inputs) };
}

export function teamBlueprintIpcHandlers({
  service,
  channelActor,
}: TeamBlueprintIpcDependencies): Pick<IpcGroupHandlers, "teamBlueprints"> {
  let installing = false;
  return {
    teamBlueprints: {
      listTeamBlueprints: handler(() => [...TEAM_BLUEPRINTS]),
      installTeamBlueprint: payloadHandler(parseInstall, async ({ id, inputs }) => {
        const blueprint = TEAM_BLUEPRINTS.find((team) => team.id === id);
        if (!blueprint || Object.keys(inputs).some((key) => !blueprint.inputs.some((input) => input.key === key)))
          throw new Error("Unknown blueprint or input.");
        if (installing) throw new Error(sourceText("error.marketplace.teamInstallBusy"));
        installing = true;
        try {
          const resolved = Object.fromEntries(
            blueprint.inputs.map(({ key, label, example }) => [key, inputs[key]?.trim() || example || label]),
          );
          for (const agent of blueprint.agents)
            memberDescription(fillInputs(agent.prompt, resolved), agent.skills, blueprint);
          const root = launchCatalogRoot();
          const skills = new Set(blueprint.agents.flatMap((agent) => agent.skills));
          const catalog = await listLaunchCatalog(root);
          const knownSkills = new Set(catalog.map((skill) => skill.slug));
          if ([...skills].some((slug) => !knownSkills.has(slug)))
            throw new Error(sourceText("error.marketplace.teamSkillsUnavailable"));
          const result = await installLaunchCatalog(root, homeSkillRoot(), true, skills);
          if (result.installed + result.existing !== skills.size)
            throw new Error(sourceText("error.marketplace.teamSkillsUnavailable"));
          const actor = channelActor();
          const team = await installTeam(blueprint, resolved, knownSkills, {
            createAgent: async ({ access, computerUse, avatarHue, name, title, description, avatarSeed }) => {
              if (!isAvatarHue(avatarHue)) throw new Error("Invalid blueprint avatar hue.");
              const agent = await runCauseEffect(
                service.createAgentProfile({ name, title, description, avatarSeed, avatarHue }),
              );
              await runCauseEffect(
                service.updateAgent({
                  agentId: agent.id,
                  access: access === "workspace" && process.platform !== "darwin" ? "full" : access,
                  computerUse,
                }),
              );
              return agent.id;
            },
            schedule: async ({ agentId, name, task, cadence, at, weekday }) => {
              service.createRoutine(
                routineForMember({
                  agentId,
                  name,
                  task,
                  cadence,
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  ...(at === undefined ? {} : { at }),
                  ...(weekday === undefined ? {} : { weekday }),
                }),
              );
            },
            createChannel: async ({ name, instructions, memberAgentIds, leadAgentId, isolated }) => {
              const channel = await runCauseEffect(
                service.channels.command(
                  {
                    type: "save",
                    operationId: randomUUID(),
                    channelId: randomUUID(),
                    draft: {
                      name,
                      title: "",
                      instructions,
                      members: memberAgentIds.map((agentId) => ({ agentId })),
                      leadAgentId,
                      isolated,
                    },
                  },
                  actor,
                ),
              );
              return channel.id;
            },
            post: async (channelId, recipientAgentId, text) => {
              await runCauseEffect(
                service.channels.command(
                  {
                    type: "send",
                    channelId,
                    recipientAgentId,
                    text,
                    operationId: randomUUID(),
                    replyToMessageId: null,
                    attachmentDraftIds: [],
                  },
                  actor,
                ),
              ).catch(() => undefined);
            },
          });
          return {
            channelId: team.channelId,
            channelName: blueprint.channel.name,
            agentIds: Object.values(team.agentIds),
          };
        } finally {
          installing = false;
        }
      }),
    },
  };
}
