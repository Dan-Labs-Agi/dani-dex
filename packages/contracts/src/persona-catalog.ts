import { type AgentProviderId, isAgentProvider } from "./agent-providers";
import { INPUT_LIMITS } from "./input-limits";
import { type AvatarHue, OTHER_AGENT_AVATAR_HUES } from "./ipc-agent-identity";
import { isBoundedString } from "./ipc-bounded-values";
import { isBoolean, isDynamicRecord, isOneOf, isString } from "./runtime-values";

/** Persona ids are the file name and the resolver's primary key, so they stay slug-shaped. */
export const PERSONA_ID_PATTERN = /^[a-z][a-z0-9-]{1,39}$/u;

export const PERSONA_LIMITS = {
  personas: 60,
  role: 60,
  summary: 300,
  aliases: 12,
  alias: 60,
  paragraphs: 40,
  paragraph: 600,
  tools: 24,
  model: 200,
} as const;

export interface PersonaModelRoute {
  provider: AgentProviderId;
  model: string;
}

export interface PersonaCapabilities {
  computerUse: boolean;
  memory: boolean;
}

export interface PersonaDefinition {
  id: string;
  role: string;
  summary: string;
  aliases: readonly string[];
  /** The persona's system prompt, paragraphs joined with a blank line. */
  instructions: string;
  /** Tool names this persona's instructions rely on. Every one is a real tool in this build. */
  tools: readonly string[];
  /** null means the new agent keeps the app's default model route. */
  modelRoute: PersonaModelRoute | null;
  capabilities: PersonaCapabilities;
  avatarHue: AvatarHue;
}

export interface PersonaSummary {
  id: string;
  role: string;
  summary: string;
  aliases: readonly string[];
  /** The persona's system prompt, so a person can read exactly what the agent will be told. */
  instructions: string;
  tools: readonly string[];
  modelRoute: PersonaModelRoute | null;
  capabilities: PersonaCapabilities;
  avatarHue: AvatarHue;
}

export interface PersonaCatalogProblem {
  /** The persona id, or `#<index>` when the entry had no usable id. */
  persona: string;
  problem: string;
}

export interface PersonaCatalogLoad {
  personas: PersonaDefinition[];
  problems: PersonaCatalogProblem[];
}

export function personaSummary(persona: PersonaDefinition): PersonaSummary {
  return {
    id: persona.id,
    role: persona.role,
    summary: persona.summary,
    aliases: persona.aliases,
    instructions: persona.instructions,
    tools: persona.tools,
    modelRoute: persona.modelRoute,
    capabilities: persona.capabilities,
    avatarHue: persona.avatarHue,
  };
}

function isText(value: unknown, maximum: number): value is string {
  return isBoundedString(value, maximum) && value.trim().length > 0;
}

function readParagraphs(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > PERSONA_LIMITS.paragraphs) return null;
  const paragraphs: string[] = [];
  for (const entry of value) {
    if (!isText(entry, PERSONA_LIMITS.paragraph)) return null;
    paragraphs.push(entry.trim());
  }
  const instructions = paragraphs.join("\n\n");
  if (instructions.length > INPUT_LIMITS.agentInstructionsFile) return null;
  return instructions;
}

function readAliases(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > PERSONA_LIMITS.aliases) return null;
  const aliases: string[] = [];
  for (const entry of value) {
    if (!isText(entry, PERSONA_LIMITS.alias)) return null;
    aliases.push(entry.trim().toLowerCase());
  }
  return aliases;
}

function readTools(value: unknown, knownTools: ReadonlySet<string>): { tools: string[] } | { problem: string } {
  if (!Array.isArray(value) || value.length === 0 || value.length > PERSONA_LIMITS.tools)
    return { problem: "tools" };
  const tools: string[] = [];
  for (const entry of value) {
    if (!isString(entry) || !knownTools.has(entry)) return { problem: `tool-unknown:${String(entry)}` };
    if (!tools.includes(entry)) tools.push(entry);
  }
  return { tools };
}

function readModelRoute(value: unknown): { route: PersonaModelRoute | null } | { problem: string } {
  if (value === null) return { route: null };
  if (
    !isDynamicRecord(value) ||
    !isAgentProvider(value.provider) ||
    !isText(value.model, PERSONA_LIMITS.model)
  )
    return { problem: "model-route" };
  return { route: { provider: value.provider, model: value.model.trim() } };
}

function readCapabilities(value: unknown): PersonaCapabilities | null {
  if (!isDynamicRecord(value) || !isBoolean(value.computerUse) || !isBoolean(value.memory)) return null;
  return { computerUse: value.computerUse, memory: value.memory };
}

function readPersona(
  entry: unknown,
  index: number,
  knownTools: ReadonlySet<string>,
  seen: ReadonlySet<string>,
): PersonaDefinition | PersonaCatalogProblem {
  const label = isDynamicRecord(entry) && isString(entry.id) ? entry.id : `#${index}`;
  const problem = (reason: string): PersonaCatalogProblem => ({ persona: label, problem: reason });
  if (!isDynamicRecord(entry)) return problem("entry");
  if (!isString(entry.id) || !PERSONA_ID_PATTERN.test(entry.id)) return problem("id");
  if (seen.has(entry.id)) return problem("duplicate-id");
  if (!isText(entry.role, PERSONA_LIMITS.role)) return problem("role");
  if (!isText(entry.summary, PERSONA_LIMITS.summary)) return problem("summary");
  const aliases = readAliases(entry.aliases);
  if (aliases === null) return problem("aliases");
  const instructions = readParagraphs(entry.instructions);
  if (instructions === null) return problem("instructions");
  const tools = readTools(entry.tools, knownTools);
  if ("problem" in tools) return problem(tools.problem);
  const modelRoute = readModelRoute(entry.modelRoute);
  if ("problem" in modelRoute) return problem(modelRoute.problem);
  const capabilities = readCapabilities(entry.capabilities);
  if (capabilities === null) return problem("capabilities");
  if (!isOneOf(OTHER_AGENT_AVATAR_HUES, entry.avatarHue)) return problem("avatar-hue");
  return {
    id: entry.id,
    role: entry.role.trim(),
    summary: entry.summary.trim(),
    aliases,
    instructions,
    tools: tools.tools,
    modelRoute: modelRoute.route,
    capabilities,
    avatarHue: entry.avatarHue,
  };
}

/**
 * Reads the persona catalog. An entry that claims a tool this build does not have is rejected rather than
 * shipped with a capability it lacks, and every rejection is reported with the entry it came from.
 */
export function readPersonaCatalog(raw: unknown, knownTools: ReadonlySet<string>): PersonaCatalogLoad {
  if (!isDynamicRecord(raw) || raw.version !== 1 || !Array.isArray(raw.personas))
    return { personas: [], problems: [{ persona: "catalog", problem: "shape" }] };
  if (raw.personas.length > PERSONA_LIMITS.personas)
    return { personas: [], problems: [{ persona: "catalog", problem: "too-many-personas" }] };
  const personas: PersonaDefinition[] = [];
  const problems: PersonaCatalogProblem[] = [];
  const seen = new Set<string>();
  raw.personas.forEach((entry, index) => {
    const read = readPersona(entry, index, knownTools, seen);
    if ("problem" in read) {
      problems.push(read);
      return;
    }
    seen.add(read.id);
    personas.push(read);
  });
  return { personas, problems };
}

export function isPersonaSummary(value: unknown): value is PersonaSummary {
  return (
    isDynamicRecord(value) &&
    isString(value.id) &&
    isString(value.role) &&
    isString(value.summary) &&
    isString(value.instructions) &&
    Array.isArray(value.aliases) &&
    value.aliases.every((alias) => isString(alias)) &&
    Array.isArray(value.tools) &&
    value.tools.every((tool) => isString(tool)) &&
    (value.modelRoute === null ||
      (isDynamicRecord(value.modelRoute) &&
        isString(value.modelRoute.provider) &&
        isString(value.modelRoute.model))) &&
    isDynamicRecord(value.capabilities) &&
    isBoolean(value.capabilities.computerUse) &&
    isBoolean(value.capabilities.memory) &&
    isOneOf(OTHER_AGENT_AVATAR_HUES, value.avatarHue)
  );
}
