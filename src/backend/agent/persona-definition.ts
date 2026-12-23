import type { AgentModelOption } from "@dani-dex/contracts/ipc";

export interface Persona {
  id: string;
  name: string;
  aliases: readonly string[];
  description: string;
  prompt: string;
  modelRoute: Pick<AgentModelOption, "provider" | "id">;
  tools: Readonly<Record<string, string>>;
  skill: { name: string; description: string; instructions: string };
}
