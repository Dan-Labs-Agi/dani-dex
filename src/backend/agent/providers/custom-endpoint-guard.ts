import { endpointOfAgentModel } from "./default-model";

/**
 * True while an agent still sits on the harness its saved endpoint declares.
 *
 * The pass's own provider cannot answer this: providerForAgent relabels a hermes agent as "dani", so a comparison
 * against the pass misses exactly the agents this guard exists for, and their saved selection is then moved to a
 * fallback without anyone being told. A genuine harness change is still allowed through, because the endpoint then
 * reports the new harness and the agent's own provider no longer matches it.
 */
export function keepsAgentOnItsEndpoint(
  agent: { provider: string; model: string },
  endpointHarnessOf: (endpointId: string) => string | null,
): boolean {
  const endpointId = endpointOfAgentModel(agent.model);
  if (endpointId === null) return false;
  const harness = endpointHarnessOf(endpointId);
  return harness !== null && agent.provider === harness;
}
