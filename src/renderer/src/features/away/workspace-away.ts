import type { SidebarAway, SidebarRunningNow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { createMemo, createSignal, onSettled, untrack } from "solid-js";
import { useTurns } from "../../turns";
import { useAgentTasks } from "../agent-tasks/agent-tasks-context";
import { useAgents } from "../agents/agents-context";
import { agentsPort } from "../agents/agents-port";
import { useConversation } from "../conversation/conversation-context";
import { isIncomingAgentMessage } from "../conversation/conversation-read-state";
import { useServerScope } from "../servers/server-scope";
import { useServers } from "../servers/servers-context";
import { createAway } from "./away";
import type { AwayFacts } from "./away-summary";

export function createWorkspaceAway(running: () => SidebarRunningNow): () => SidebarAway | undefined {
  const { activeServerId } = useServers();
  const serverId = untrack(activeServerId);
  const serverScope = useServerScope();
  const { agentList, userPausedAgentIds } = useAgents();
  const { conversations } = useConversation();
  const { activeTurns, failedTurns } = useTurns();
  const agentTasks = useAgentTasks();
  const agentIds = createMemo(() =>
    agentList().flatMap((agent) => (userPausedAgentIds().has(agent.id) ? [] : [agent.id])),
  );

  const [otherFailures, setOtherFailures] = createSignal<ReadonlySet<string>>(new Set());
  onSettled(() =>
    agentsPort().agent.onEvent((event) => {
      if (event.type !== "turn-completed" || event.status !== "failed") return;
      const main = agentList().some((agent) => agent.id === event.agentId && agent.threadId === event.threadId);
      if (!main) setOtherFailures((turns) => new Set(turns).add(event.turnId));
    }),
  );
  const mainFailures = createMemo(() =>
    Object.fromEntries(Object.entries(failedTurns()).filter(([, turnId]) => turnId && !otherFailures().has(turnId))),
  );

  const lastAnswer: AwayFacts["lastAnswer"] = (agentId, ended) => {
    const message = conversations[agentId]?.messages.findLast(
      (candidate) =>
        ended(candidate) &&
        isIncomingAgentMessage(candidate) &&
        (candidate.kind === undefined || candidate.kind === "text") &&
        !candidate.senderAgentId &&
        !candidate.streaming &&
        candidate.status !== "Stopped",
    );
    return message?.createdAt
      ? {
          text: message.body,
          createdAt: message.createdAt,
          turnId: message.turnId,
          failed: message.status === "Failed",
        }
      : undefined;
  };

  return createAway({
    serverId: () => serverId,
    loaded: serverScope.loaded,
    running,
    facts: () => ({
      agentIds: agentIds(),
      requests: running().work.requests,
      failedTurns: mainFailures(),
      tasks: agentIds().flatMap((agentId) => agentTasks.snapshot(agentId)?.tasks ?? []),
      activeTurns: activeTurns(),
      lastAnswer,
    }),
  });
}
