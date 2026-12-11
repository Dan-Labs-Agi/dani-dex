import type { LaunchCatalogResult } from "@openbot/contracts/ipc";
import { sourceText } from "@openbot/i18n/source";
import { z } from "zod";
import { fillInputs, memberDescription, roomRules, validateTeamBlueprint } from "./team-blueprint";
import { TEAM_BLUEPRINTS } from "./team-blueprints";

export const teamBlueprintsToolSchema = z.strictObject({
  id: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .describe("A blueprint id from the list. Omit it to list the blueprints.")
    .optional(),
  inputs: z
    .record(z.string().max(60), z.string().max(400))
    .describe("The values for the blueprint's inputs, as the user gave them. Never guess one.")
    .optional(),
  userConfirmed: z
    .boolean()
    .describe(
      "Set true only after the user has answered yes, in this chat, to the summary this tool returned. Without it you get the summary and no create calls.",
    )
    .optional(),
});

/** Brings catalog skills into the shared skills folder. The app registers the real one at startup. */
export type TeamSkillInstaller = (
  slugs: readonly string[],
) => Promise<Pick<LaunchCatalogResult, "installed" | "existing" | "issues">>;
let installTeamSkills: TeamSkillInstaller | null = null;
export function setTeamSkillInstaller(installer: TeamSkillInstaller | null): void {
  installTeamSkills = installer;
}

export type TeamBlueprintsToolResult = { ok: true; value: unknown } | { ok: false; error: string };

/**
 * Lists the blueprints. With an id it first returns a summary for the user and no create calls. Only with
 * userConfirmed does it bring the team's skills into the shared folder and return the exact create_agent and
 * create_channel calls. It creates no agent or channel itself, so the existing tools and their rules still decide that.
 */
export async function teamBlueprintsTool(
  args: z.infer<typeof teamBlueprintsToolSchema>,
): Promise<TeamBlueprintsToolResult> {
  if (args.id === undefined)
    return {
      ok: true,
      value: {
        blueprints: TEAM_BLUEPRINTS.map((t) => ({ id: t.id, name: t.name, tagline: t.tagline, inputs: t.inputs })),
      },
    };
  const template = TEAM_BLUEPRINTS.find((candidate) => candidate.id === args.id);
  if (!template) return { ok: false, error: "No blueprint has that id. Call team_blueprints with no id." };
  // Skill slugs are checked against the real catalog in CI, so here only the structure is checked.
  const slugs = new Set(template.agents.flatMap((agent) => agent.skills));
  const problem = validateTeamBlueprint(template, slugs).errors[0];
  if (problem) return { ok: false, error: `This blueprint is not valid: ${problem}` };
  const inputs = args.inputs ?? {};
  try {
    if (args.userConfirmed !== true) {
      for (const input of template.inputs) fillInputs(`{{${input.key}}}`, inputs);
      return {
        ok: true,
        value: {
          status: "needs_user_yes",
          nothingCreated: true,
          instruction:
            "STOP. Nothing has been created. Show the user this summary in your own words and wait for their answer. Do not call create_agent or create_channel yet. Call team_blueprints again with userConfirmed true only after the user has said yes.",
          team: template.name,
          members: template.agents.map((agent) => ({ name: agent.name, title: agent.title })),
          provenance: template.provenance,
          willAlwaysAskUserFirst: template.guardrails,
        },
      };
    }
    if (!installTeamSkills)
      return { ok: false, error: "The skills could not be installed in this build, so no team was made." };
    const skills = await installTeamSkills([...slugs]);
    if (skills.installed + skills.existing < slugs.size)
      return {
        ok: false,
        error: sourceText("error.skill.teamInstallIncomplete", {
          entries: skills.issues.map(({ entry, reason }) => `${entry} (${reason})`).join(", "),
        }),
      };
    const agents = template.agents.map((agent) => ({
      key: agent.key,
      createAgent: {
        name: agent.name,
        title: agent.title,
        description: memberDescription(fillInputs(agent.prompt, inputs), agent.skills, template),
        avatarSeed: agent.avatarSeed,
        avatarHue: agent.avatarHue,
        initialMessage: `You are ${agent.name}, ${agent.title}, on the team "${template.name}". Read your role and wait in the channel for work. Do not start anything yet.`,
      },
    }));
    return {
      ok: true,
      value: {
        id: template.id,
        provenance: template.provenance,
        skills,
        steps: [
          "The user said yes. Call create_agent once per entry in agents, in order, with its createAgent values.",
          "Call create_channel with channel, replacing each key in memberKeys with the id that create_agent returned.",
          "Call send_to_channel with the first brief.",
        ],
        agents,
        channel: {
          name: template.channel.name,
          instructions: roomRules(template),
          memberKeys: template.agents.map((agent) => agent.key),
          leadKey: template.channel.lead,
          isolated: template.channel.isolated,
        },
        firstBrief: fillInputs(template.firstBrief, inputs),
        willAlwaysAskUserFirst: template.guardrails,
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
