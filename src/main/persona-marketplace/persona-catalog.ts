/**
 * The persona registry reads the catalog that ships with the app. Adding a persona means adding one entry to
 * `resources/persona-catalog/catalog.json`; the loader rejects an entry that claims a tool this build does not
 * have, so a persona can never advertise a capability it lacks.
 */
import { type PersonaCatalogLoad, type PersonaDefinition, readPersonaCatalog } from "@openbot/contracts/ipc";
import catalog from "../../../resources/persona-catalog/catalog.json";
import { BUILTIN_TOOL_CATALOG } from "../../backend/agent/tool-catalog";

/** Every tool name this build actually exposes to an agent. */
export const PERSONA_KNOWN_TOOLS: ReadonlySet<string> = new Set(BUILTIN_TOOL_CATALOG.map((tool) => tool.name));

let cached: PersonaCatalogLoad | null = null;

export function personaCatalog(knownTools: ReadonlySet<string> = PERSONA_KNOWN_TOOLS): PersonaCatalogLoad {
  if (knownTools === PERSONA_KNOWN_TOOLS) {
    cached ??= readPersonaCatalog(catalog, knownTools);
    return cached;
  }
  return readPersonaCatalog(catalog, knownTools);
}

export function listPersonas(): readonly PersonaDefinition[] {
  return personaCatalog().personas;
}

export function findPersona(personaId: string): PersonaDefinition | undefined {
  return listPersonas().find((persona) => persona.id === personaId);
}
