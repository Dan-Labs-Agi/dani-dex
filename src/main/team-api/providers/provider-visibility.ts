import { isAgentProvider } from "@dani-dex/contracts/agent-providers";
import type { AgentSummary } from "@dani-dex/contracts/ipc";
import type { TeamProtocolV1JsonObject, TeamProtocolV1JsonValue } from "@dani-dex/contracts/team-protocol/v1";

const FROZEN_PROVIDERS: ReadonlyMap<number, readonly string[]> = (() => {
  const v1 = ["codex", "claude", "grok"];
  const v4 = [...v1, "opencode"];
  const v5 = [...v4, "antigravity", "acp"];
  const v6 = [...v5, "cursor", "cline"];
  const v7 = [...v6, "pi", "muse"];
  return new Map([
    [1, v1],
    [2, v1],
    [3, v1],
    [4, v4],
    [5, v5],
    [6, v6],
    [7, v7],
  ]);
})();

/** Hermes is the only harness, so every agent is on "dani". A peer on an older protocol cannot name it, so it sees a provider it can render. */
const HERMES_PROVIDERS: readonly string[] = ["dani", "hermes"];
const STAND_IN_PROVIDER = "codex";

function knownProviders(protocol: number): readonly string[] | undefined {
  return FROZEN_PROVIDERS.get(Math.max(1, Math.min(protocol, 8)));
}

function standsInForHermes(value: unknown, protocol: number): boolean {
  const known = knownProviders(protocol);
  return known !== undefined && typeof value === "string" && HERMES_PROVIDERS.includes(value) && !known.includes(value);
}

/** The agent as an older peer will see it, with Dani shown as a provider that peer can render. */
export function agentForPeer<T extends { provider: string }>(agent: T, protocol: number): T {
  return standsInForHermes(agent.provider, protocol) ? { ...agent, provider: STAND_IN_PROVIDER } : agent;
}

/** True when an older peer has no name for this provider. Status rows, auth kinds and model rows for it are dropped. */
function isUnknownToPeer(value: unknown, protocol: number): boolean {
  const known = knownProviders(protocol);
  return known !== undefined && isAgentProvider(value) && !known.includes(value);
}

/** True when an object carrying this provider must be hidden. Agents on Dani are not: they show a stand-in. */
export function isPeerHiddenProvider(value: unknown, protocol: number): boolean {
  return isUnknownToPeer(value, protocol) && !standsInForHermes(value, protocol);
}

function isPeerHiddenId(value: TeamProtocolV1JsonObject, protocol: number, listKey: string): boolean {
  if (value.id === "opencode" || value.id === "antigravity") return isUnknownToPeer(value.id, protocol);
  const statusRow = listKey === "providers" && typeof value.state === "string";
  return statusRow && isUnknownToPeer(value.id, protocol);
}

export function hiddenProviderAgentIds(agents: readonly AgentSummary[], protocol: number): Set<string> {
  return new Set(agents.filter((agent) => isPeerHiddenProvider(agent.provider, protocol)).map((agent) => agent.id));
}

export function legacyProviderView(value: unknown, hiddenIds: ReadonlySet<string>): TeamProtocolV1JsonValue {
  const json: TeamProtocolV1JsonValue = JSON.parse(JSON.stringify(value));
  return project(json, hiddenIds, 1);
}

export function hiddenAgentView(
  value: unknown,
  hiddenIds: ReadonlySet<string>,
  protocol: 4 | 5 | 6 | 7 | 8,
): TeamProtocolV1JsonValue {
  const json: TeamProtocolV1JsonValue = JSON.parse(JSON.stringify(value));
  return project(json, hiddenIds, protocol);
}

function project(
  value: TeamProtocolV1JsonValue,
  hiddenIds: ReadonlySet<string>,
  protocol: number,
  key = "",
  listKey = "",
): TeamProtocolV1JsonValue {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if ((key === "agentOrder" || key === "agentIds") && typeof item === "string" && hiddenIds.has(item)) return [];
      const visible = project(item, hiddenIds, protocol, "", key);
      return visible === null && item !== null ? [] : [visible];
    });
  }
  if (value === null || typeof value !== "object") return value;
  const modelRow = "supportedReasoningEfforts" in value;
  if (
    (modelRow ? isUnknownToPeer(value.provider, protocol) : isPeerHiddenProvider(value.provider, protocol)) ||
    isPeerHiddenId(value, protocol, listKey) ||
    (typeof value.id === "string" && hiddenIds.has(value.id)) ||
    (value.kind !== "agent" && typeof value.agentId === "string" && hiddenIds.has(value.agentId))
  )
    return null;
  if (key === "auth" && isUnknownToPeer(value.kind, protocol)) return { kind: "unknown" };
  const hiddenStatusProvider =
    "cliVersion" in value &&
    typeof value.auth === "object" &&
    value.auth !== null &&
    !Array.isArray(value.auth) &&
    isUnknownToPeer(value.auth.kind, protocol);
  const result: TeamProtocolV1JsonObject = {};
  for (const [field, child] of Object.entries(value)) {
    if (field === "provider" && !modelRow && standsInForHermes(child, protocol)) {
      result[field] = STAND_IN_PROVIDER;
      continue;
    }
    if ((key === "agentAssignments" || key === "agents") && hiddenIds.has(field)) continue;
    if (hiddenStatusProvider && (field === "cliVersion" || field === "message")) {
      result[field] = null;
      continue;
    }
    const visible =
      (field === "typingAgentId" || field === "leadAgentId") && typeof child === "string" && hiddenIds.has(child)
        ? null
        : project(child, hiddenIds, protocol, field);
    if (visible === null && child !== null && ["snapshot", "page", "approval", "request"].includes(field)) return null;
    result[field] = visible;
  }
  return result;
}
