import type { AgentTask } from "@dani-dex/contracts/ipc";
import { isAgentTaskActive } from "@dani-dex/team-client/agent-tasks";
import type { AgentMessage } from "@dani-dex/ui/data";
import type { useConversationViewScope } from "./conversation-scope";
import type { SideThread } from "./conversation-types";
import { PENDING_SEND_ID_PREFIX } from "./stores/pending-send-store";

type ChatScope = ReturnType<typeof useConversationViewScope>;

export function chatIsIdle(
  scope: Pick<ChatScope, "presentedQueueDeliveries" | "props" | "renderedAgentActivity">,
): boolean {
  const { presentedQueueDeliveries, props, renderedAgentActivity } = scope;
  return (
    !props.activeTurnId &&
    presentedQueueDeliveries().length === 0 &&
    !(props.queue?.welcome && props.queue.agentId === props.agent?.id) &&
    !renderedAgentActivity() &&
    !props.prompt
  );
}

function givesWork(row: AgentMessage): boolean {
  return row.author === "you" || row.exchange !== undefined;
}

export function chatAtStart(scope: Pick<ChatScope, "props" | "timelineMessages">): boolean {
  const { props, timelineMessages } = scope;
  if (props.discontinuous) return false;
  const newChatAt = props.messages.findLastIndex((row) => row.actionMarker?.kind === "context-reset");
  if (newChatAt < 0 && props.hasOlder) return false;
  return (
    !props.messages.slice(newChatAt + 1).some(givesWork) &&
    !timelineMessages().some((row) => row.id.startsWith(PENDING_SEND_ID_PREFIX))
  );
}

export type ThreadChat = Pick<SideThread, "conversation" | "olderMessages" | "newerMessages">;

export function threadAtStart(task: AgentTask | null, chat: ThreadChat | undefined): boolean {
  if (task === null) return true;
  return (
    !isAgentTaskActive(task) && chat?.conversation?.messages.length === 0 && !chat.olderMessages && !chat.newerMessages
  );
}
