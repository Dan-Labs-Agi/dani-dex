import {
  isPersonaSummary,
  PERSONA_ID_PATTERN,
  type PersonaCatalogProblem,
  type PersonaModelRoute,
  type PersonaSummary,
} from "./persona-catalog";
import { isDynamicRecord, isNumber, isString } from "./runtime-values";

export interface PersonaCatalogView {
  personas: PersonaSummary[];
  problems: PersonaCatalogProblem[];
}

export type PersonaResolutionView =
  | { kind: "matched"; persona: PersonaSummary; matchedOn: string; score: number }
  | { kind: "ambiguous"; candidates: PersonaSummary[] }
  | { kind: "none"; request: string; knownRoles: string[] };

export interface StartPersonaInput {
  personaId: string;
}

export interface PersonaStartResult {
  agentId: string;
  name: string;
  role: string;
  personaId: string;
  /** The route the new agent runs on, and whether the persona asked for it or the app default applied. */
  appliedRoute: { provider: string; model: string; source: "persona" | "app-default" };
  tools: string[];
  instructionsFile: string;
}

function isProblem(value: unknown): value is PersonaCatalogProblem {
  return isDynamicRecord(value) && isString(value.persona) && isString(value.problem);
}

function isRoute(value: unknown): value is PersonaModelRoute {
  return isDynamicRecord(value) && isString(value.provider) && isString(value.model);
}

export function isPersonaCatalogView(value: unknown): value is PersonaCatalogView {
  return (
    isDynamicRecord(value) &&
    Array.isArray(value.personas) &&
    value.personas.every(isPersonaSummary) &&
    Array.isArray(value.problems) &&
    value.problems.every(isProblem)
  );
}

export function decodePersonaCatalogFromMain(value: unknown): PersonaCatalogView {
  if (!isPersonaCatalogView(value)) throw new Error("Invalid persona catalog.");
  return { personas: value.personas, problems: value.problems };
}

export function isPersonaResolutionView(value: unknown): value is PersonaResolutionView {
  if (!isDynamicRecord(value)) return false;
  switch (value.kind) {
    case "matched":
      return (
        isPersonaSummary(value.persona) &&
        isString(value.matchedOn) &&
        isNumber(value.score) &&
        value.score >= 0 &&
        value.score <= 1
      );
    case "ambiguous":
      return Array.isArray(value.candidates) && value.candidates.every(isPersonaSummary);
    case "none":
      return (
        isString(value.request) &&
        Array.isArray(value.knownRoles) &&
        value.knownRoles.every((role) => isString(role))
      );
    default:
      return false;
  }
}

export function decodePersonaResolutionFromMain(value: unknown): PersonaResolutionView {
  if (!isPersonaResolutionView(value)) throw new Error("Invalid persona resolution.");
  return value;
}

export function isPersonaStartResult(value: unknown): value is PersonaStartResult {
  return (
    isDynamicRecord(value) &&
    isString(value.agentId) &&
    isString(value.name) &&
    isString(value.role) &&
    isString(value.personaId) &&
    isDynamicRecord(value.appliedRoute) &&
    isString(value.appliedRoute.provider) &&
    isString(value.appliedRoute.model) &&
    (value.appliedRoute.source === "persona" || value.appliedRoute.source === "app-default") &&
    Array.isArray(value.tools) &&
    value.tools.every((tool) => isString(tool)) &&
    isString(value.instructionsFile)
  );
}

export function decodePersonaStartResultFromMain(value: unknown): PersonaStartResult {
  if (!isPersonaStartResult(value)) throw new Error("Invalid persona start result.");
  return value;
}

export function parseStartPersonaInput(value: unknown): StartPersonaInput {
  if (!isDynamicRecord(value) || !isString(value.personaId) || !PERSONA_ID_PATTERN.test(value.personaId))
    throw new Error("Invalid persona start input.");
  return { personaId: value.personaId };
}

export function isPersonaModelRoute(value: unknown): value is PersonaModelRoute {
  return isRoute(value);
}
