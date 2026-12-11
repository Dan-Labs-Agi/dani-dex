import type {
  AgentSummary,
  AvatarHue,
  PersonaDefinition,
  PersonaStartResult,
  UpdateAgentInput,
} from "@openbot/contracts/ipc";
import { Effect, Result } from "effect";
import type { AgentLifecycleFailed } from "../../backend/agent-service";
import { readAgentInstructionsFile, saveAgentInstructionsFile } from "../../backend/agent/workspace-instructions";
import { findPersona } from "./persona-catalog";

export type PersonaStartFailureReason = "unknown-persona" | "create" | "instructions" | "settings";

export class PersonaStartFailed extends Error {
  constructor(readonly reason: PersonaStartFailureReason) {
    super(`persona start failed: ${reason}`);
  }
}

export interface PersonaStartAgents {
  createAgentProfile(input: {
    name: string;
    title?: string;
    description: string;
    avatarSeed: string;
    avatarHue: AvatarHue;
  }): Effect.Effect<AgentSummary, AgentLifecycleFailed>;
  updateAgent(input: UpdateAgentInput): Effect.Effect<AgentSummary, AgentLifecycleFailed>;
  deleteAgent(agentId: string): Effect.Effect<void, AgentLifecycleFailed>;
}

async function run<A>(effect: Effect.Effect<A, AgentLifecycleFailed>, reason: PersonaStartFailureReason): Promise<A> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (Result.isSuccess(result)) return result.success;
  throw new PersonaStartFailed(reason);
}

function instructionsFor(persona: PersonaDefinition, existing: string): string {
  const current = existing.trim();
  if (!current) return persona.instructions;
  return `${persona.instructions}\n\n## Workspace notes\n\n${current}\n`;
}

/**
 * Starts a running agent from a persona: its own workspace instructions, the capability toggles the persona
 * declares, and the persona's model route when it names one. A persona with `modelRoute: null` keeps whatever
 * route the app gives a new agent, so this never overrides the managed routing configuration.
 */
export async function startPersonaAgent(
  agents: PersonaStartAgents,
  personaId: string,
): Promise<PersonaStartResult> {
  const persona = findPersona(personaId);
  if (!persona) throw new PersonaStartFailed("unknown-persona");

  const created = await run(
    agents.createAgentProfile({
      name: persona.role,
      title: persona.role,
      description: persona.summary,
      avatarSeed: persona.id,
      avatarHue: persona.avatarHue,
    }),
    "create",
  );

  let agent = created;
  try {
    const current = await Effect.runPromise(readAgentInstructionsFile(agent.workspacePath));
    const saved = await Effect.runPromise(
      Effect.result(saveAgentInstructionsFile(agent.workspacePath, instructionsFor(persona, current.text), current.text)),
    );
    if (Result.isFailure(saved)) throw new PersonaStartFailed("instructions");

    if (persona.modelRoute)
      agent = await run(
        agents.updateAgent({
          agentId: agent.id,
          provider: persona.modelRoute.provider,
          model: persona.modelRoute.model,
        }),
        "settings",
      );

    agent = await run(
      agents.updateAgent({
        agentId: agent.id,
        computerUse: persona.capabilities.computerUse,
        memory: persona.capabilities.memory,
      }),
      "settings",
    );
  } catch (error) {
    // A half-built agent with the wrong instructions is worse than no agent: remove it before reporting.
    await Effect.runPromise(Effect.result(agents.deleteAgent(created.id)));
    throw error instanceof PersonaStartFailed ? error : new PersonaStartFailed("instructions");
  }

  return {
    agentId: agent.id,
    name: agent.name,
    role: persona.role,
    personaId: persona.id,
    appliedRoute: {
      provider: agent.provider,
      model: agent.model,
      source: persona.modelRoute ? "persona" : "app-default",
    },
    tools: [...persona.tools],
    instructionsFile: "AGENTS.md",
  };
}
