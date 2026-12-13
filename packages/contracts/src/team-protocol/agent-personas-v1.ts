import { isDynamicRecord, isString } from "../runtime-values";

export const AGENT_PERSONAS_CAPABILITY = "agent-personas-v1";
export const AGENT_PERSONAS_ROUTE = "/v1/agent-personas";

export function requestedPersonaRole(text: string): string | undefined {
  return /^give me (?:the |an? )?([a-z][a-z &-]{0,119})[.!?]*$/iu.exec(text.trim())?.[1];
}

export interface AgentPersonaListing {
  id: string;
  name: string;
  aliases: readonly string[];
  description: string;
}

export function decodeAgentPersonasFromHost(value: unknown): AgentPersonaListing[] {
  if (!Array.isArray(value)) throw new Error("Invalid persona catalogue.");
  return value.map((row: unknown) => {
    if (
      !isDynamicRecord(row) ||
      !isString(row.id) ||
      !isString(row.name) ||
      !isString(row.description) ||
      !Array.isArray(row.aliases) ||
      !row.aliases.every(isString)
    )
      throw new Error("Invalid persona listing.");
    return { id: row.id, name: row.name, description: row.description, aliases: row.aliases };
  });
}
