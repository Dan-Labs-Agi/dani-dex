import type { AgentRuntimeSnapshot } from "@dani-dex/contracts/ipc";
import type { SidebarAway, SidebarRunningNow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { createMemo, createSignal, onSettled } from "solid-js";
import { toAgentMessages } from "../../app-message-projection";
import { appendLatestRuntimeMessages } from "../agents/agent-runtime-snapshot";
import { createAway } from "../away/away";
import type { createWebAgentThreads } from "./web-agent-threads";
import type { WebWorkspace } from "./web-client-context";

export function createWebAway(input: {
  workspace: Pick<WebWorkspace, "state" | "onHostEvent">;
  threads: () => ReturnType<typeof createWebAgentThreads> | undefined;
  pausedAgentIds: () => ReadonlySet<string>;
  activeTurns: () => Readonly<Record<string, string | null>>;
  running: () => SidebarRunningNow | undefined;
}): () => SidebarAway | undefined {
  const { state, onHostEvent } = input.workspace;
  const serverId = () => state.host?.hostId;
  const [latest, setLatest] = createSignal<{ hostId: string | undefined; snapshot: AgentRuntimeSnapshot }>();
  onSettled(() =>
    onHostEvent((event) => {
      if (event.type === "runtime-snapshot") setLatest({ hostId: serverId(), snapshot: event.snapshot });
    }),
  );
  const snapshot = () => {
    const held = latest();
    return held && held.hostId === serverId() ? held.snapshot : undefined;
  };
  const snapshotTurns = () => {
    const mainThreads = new Set(state.agents.map((agent) => agent.threadId));
    const turns = (snapshot()?.activeTurns ?? []).filter((turn) => mainThreads.has(turn.threadId));
    return Object.fromEntries(turns.map((turn) => [turn.agentId, turn.turnId]));
  };
  const agentIds = createMemo(() =>
    state.agents.flatMap((agent) => (input.pausedAgentIds().has(agent.id) ? [] : [agent.id])),
  );

  return createAway({
    serverId,
    loaded: () => state.status === "online" && state.synced,
    running: input.running,
    loadLists: () => {
      for (const agentId of agentIds()) input.threads()?.tasks.ensureTasks(agentId);
    },
    facts: () => ({
      agentIds: agentIds(),
      requests: input.running()?.work.requests ?? [],
      failedTurns: Object.fromEntries((snapshot()?.failedTurns ?? []).map((turn) => [turn.agentId, turn.turnId])),
      tasks: agentIds().flatMap((agentId) => input.threads()?.tasks.snapshot(agentId)?.tasks ?? []),
      activeTurns: { ...snapshotTurns(), ...input.activeTurns() },
      messages: (agentId) => {
        const loaded = toAgentMessages(state.conversations[agentId]?.page?.messages ?? [], agentId);
        const newest = snapshot()?.latestMessages.filter((message) => message.agentId === agentId) ?? [];
        return appendLatestRuntimeMessages({ [agentId]: loaded }, newest)[agentId];
      },
    }),
  });
}
