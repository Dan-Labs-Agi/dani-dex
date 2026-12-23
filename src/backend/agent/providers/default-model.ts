import { type AgentModelId, type AgentProviderId, defaultProviderModel, isAgentModel } from "@dani-dex/contracts/ipc";

/** The endpoint inside a model id: "custom:<endpoint>:<model>", or "<endpoint>/<model>" from a harness that uses that form. */
export function endpointOfAgentModel(model: string | null | undefined): string | null {
  if (!model) return null;
  if (model.startsWith("custom:")) {
    const rest = model.slice("custom:".length);
    const end = rest.indexOf(":");
    return end > 0 ? rest.slice(0, end) : null;
  }
  const slash = model.indexOf("/");
  return slash > 0 ? model.slice(0, slash) : null;
}

/**
 * A provider's default model, keeping the endpoint the agent is already on. An endpoint's model id is only valid with
 * its endpoint in it, so writing the bare default would silently move the agent off its endpoint.
 */
export function defaultModelFor(provider: AgentProviderId, currentModel?: string | null): AgentModelId {
  const fallback = defaultProviderModel(provider);
  const endpoint = endpointOfAgentModel(currentModel);
  const kept = endpoint ? `custom:${endpoint}:${fallback}` : null;
  return kept && isAgentModel(kept) ? kept : fallback;
}
