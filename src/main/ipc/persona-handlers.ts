import {
  type PersonaCatalogView,
  type PersonaResolutionView,
  parseStartPersonaInput,
  personaSummary,
} from "@openbot/contracts/ipc";
import { sourceText } from "@openbot/i18n/source";
import { personaCatalog } from "../persona-marketplace/persona-catalog";
import { resolvePersona } from "../persona-marketplace/persona-resolver";
import { type PersonaStartAgents, PersonaStartFailed, startPersonaAgent } from "../persona-marketplace/persona-start-service";
import { type IpcGroupHandlers, handler, payloadHandler } from "./define-ipc-group";
import { stringPayload } from "./validation";

export interface PersonaIpcDependencies {
  agents: PersonaStartAgents;
}

const START_FAILURE_TEXT = {
  "unknown-persona": "error.persona.unknown",
  create: "error.persona.startFailed",
  instructions: "error.persona.instructionsFailed",
  settings: "error.persona.settingsFailed",
} as const satisfies Record<PersonaStartFailed["reason"], string>;

export function personaIpcHandlers({ agents }: PersonaIpcDependencies): Pick<IpcGroupHandlers, "personas"> {
  return {
    personas: {
      list: handler((): PersonaCatalogView => {
        const { personas, problems } = personaCatalog();
        return { personas: personas.map(personaSummary), problems };
      }),
      resolve: payloadHandler(
        stringPayload("request", 400),
        (request): PersonaResolutionView => {
          const resolution = resolvePersona(
            request,
            personaCatalog().personas,
          );
          switch (resolution.kind) {
            case "matched":
              return {
                kind: "matched",
                persona: personaSummary(resolution.persona),
                matchedOn: resolution.matchedOn,
                score: resolution.score,
              };
            case "ambiguous":
              return { kind: "ambiguous", candidates: resolution.candidates.map(personaSummary) };
            case "none":
              return {
                kind: "none",
                request,
                knownRoles: personaCatalog().personas.map((persona) => persona.role),
              };
          }
        },
      ),
      start: payloadHandler(parseStartPersonaInput, async (input) => {
          try {
            return await startPersonaAgent(agents, input.personaId);
          } catch (error) {
            if (error instanceof PersonaStartFailed)
              throw new Error(sourceText(START_FAILURE_TEXT[error.reason], { id: input.personaId }));
            throw error;
          }
      }),
    },
  };
}
