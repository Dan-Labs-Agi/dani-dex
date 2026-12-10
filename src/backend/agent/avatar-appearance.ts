import { randomUUID } from "node:crypto";
import { isChiefSeed } from "@openbot/brand/characters";
import {
  type AgentSummary,
  type AvatarColor,
  type AvatarHue,
  isChiefOnlyAvatarColor,
  isChiefOnlyAvatarHue,
  nearestAvatarHue,
  OTHER_AGENT_AVATAR_HUES,
} from "@openbot/contracts/ipc";

type AvatarFields = Pick<AgentSummary, "avatarSeed" | "avatarHue" | "avatarColor">;
type AgentAppearance = AvatarFields & Pick<AgentSummary, "id" | "name">;

/**
 * Repairs agents saved before the one-crown rule: only the Chief of Staff keeps Chief's face and purple.
 * The keeper is the agent named "Chief of Staff" if it holds the face, otherwise the oldest agent that does.
 */
export function repairChiefAppearance(agents: AgentAppearance[]): boolean {
  const holders = agents.filter((agent) => isChiefSeed(agent.avatarSeed));
  const keeper = holders.find((agent) => agent.name === "Chief of Staff") ?? holders[holders.length - 1];
  let changed = false;
  for (const agent of agents) {
    if (agent === keeper) continue;
    const before = `${agent.avatarSeed}|${agent.avatarHue}|${agent.avatarColor ?? ""}`;
    if (isChiefSeed(agent.avatarSeed)) agent.avatarSeed = randomUUID();
    removeReservedPurple(agent);
    if (before !== `${agent.avatarSeed}|${agent.avatarHue}|${agent.avatarColor ?? ""}`) changed = true;
  }
  return changed;
}

/** The crown belongs to one agent, the Chief of Staff. Any other agent asking for it gets a random face. */
export function uniqueChiefSeed(agents: readonly AgentAppearance[], seed: string, agentId: string): string {
  if (!isChiefSeed(seed)) return seed;
  const held = agents.some((other) => other.id !== agentId && isChiefSeed(other.avatarSeed));
  return held ? randomUUID() : seed;
}

/** Purple is Chief's colour. Any other agent that ends up with it gets a random non-purple hue. */
export function removeReservedPurple(agent: AvatarFields): void {
  if (isChiefSeed(agent.avatarSeed)) return;
  const purple =
    isChiefOnlyAvatarHue(agent.avatarHue) ||
    (agent.avatarColor !== undefined && isChiefOnlyAvatarColor(agent.avatarColor));
  if (!purple) return;
  delete agent.avatarColor;
  agent.avatarHue = OTHER_AGENT_AVATAR_HUES[Math.floor(Math.random() * OTHER_AGENT_AVATAR_HUES.length)] ?? 0;
}

export function applyAvatarColor(
  agent: Omit<AvatarFields, "avatarSeed">,
  hue: AvatarHue | null,
  color: AvatarColor | null | undefined,
  hueChanged = true,
): void {
  if (color) {
    agent.avatarColor = color;
    agent.avatarHue = nearestAvatarHue(color);
    return;
  }
  agent.avatarHue = hue;
  if (color === null || hueChanged) delete agent.avatarColor;
}
