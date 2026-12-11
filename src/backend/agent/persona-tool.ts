import { join } from "node:path";
import { Effect } from "effect";
import { writeFileAtomically } from "../atomic-json-file";
import { PERSONAS, type Persona } from "./persona-registry";
import { ToolOperationFailed, toToolOperationFailed } from "./tool-operation";
import { saveAgentInstructionsFile } from "./workspace-instructions";

export function personaCatalog() {
  return PERSONAS.map(({ id, name, aliases, description, modelRoute, skill }) => ({
    id,
    name,
    aliases,
    description,
    modelRoute,
    skill: skill.name,
  }));
}

export const preparePersonaWorkspace = Effect.fn("Persona.prepareWorkspace")(function* (
  workspace: string,
  persona: Persona,
) {
  const { skill } = persona;
  const skillPath = `.agents/skills/${skill.name}/SKILL.md`;
  yield* saveAgentInstructionsFile(
    workspace,
    `${persona.prompt}\n\n## ${skill.description}\n\n${skill.instructions}\n`,
    "",
  ).pipe(Effect.mapError((failure) => new ToolOperationFailed({ cause: failure.cause ?? failure })));
  yield* writeFileAtomically(
    join(workspace, skillPath),
    `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n\n${skill.instructions}\n`,
    { createDirectory: true },
  ).pipe(toToolOperationFailed);
});
