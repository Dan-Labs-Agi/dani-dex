import { join } from "node:path";
import { Effect } from "effect";
import { writeFileAtomically } from "../lib/atomic-json-file";
import { saveAgentInstructionsFile } from "./instructions/workspace-instructions";
import type { Persona } from "./persona-definition";
import { PERSONAS } from "./persona-registry";
import { ToolOperationFailed, toToolOperationFailed } from "./tools/tool-operation";

export function personaListings() {
  return PERSONAS.map(({ id, name, aliases, description }) => ({ id, name, aliases, description }));
}

export function personaCatalog() {
  return PERSONAS.map(({ id, name, aliases, description, modelRoute, skill, tools }) => ({
    id,
    name,
    aliases,
    description,
    modelRoute,
    skill: skill.name,
    tools: Object.keys(tools),
  }));
}

export const preparePersonaWorkspace = Effect.fn("Persona.prepareWorkspace")(function* (
  workspace: string,
  persona: Persona,
) {
  const { skill, tools } = persona;
  const skillPath = `.agents/skills/${skill.name}/SKILL.md`;
  const toolGuide = Object.entries(tools)
    .map(([name, use]) => `- ${name}: ${use}`)
    .join("\n");
  const playbook = `${skill.instructions}\n\n## Tools, when available\n\n${toolGuide}\n`;
  yield* saveAgentInstructionsFile(workspace, `${persona.prompt}\n\n## ${skill.description}\n\n${playbook}`, "").pipe(
    Effect.mapError((failure) => new ToolOperationFailed({ cause: failure.cause ?? failure })),
  );
  yield* writeFileAtomically(
    join(workspace, skillPath),
    `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n\n${playbook}`,
    { createDirectory: true },
  ).pipe(toToolOperationFailed);
});
