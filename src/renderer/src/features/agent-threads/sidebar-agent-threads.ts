import { sideThreadItem } from "@dani-dex/ui/features/conversation/threads/thread-items";
import { MAIN_THREAD_ID } from "@dani-dex/ui/features/conversation/threads/thread-types";
import { sidebarThreadWaits } from "@dani-dex/ui/features/sidebar/sidebar-agent-states";
import type { SidebarAgentState, SidebarAgentThreads } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { createEffect, createMemo } from "solid-js";
import type { AgentTasks } from "../agent-tasks/agent-tasks-state";
import type { useConversationController } from "../conversation/conversation-controller-context";
import type { AgentThreadTabsState } from "./agent-thread-tabs";
import { type ThreadWaits, taskWaitsFor } from "./conversation-threads";

interface SidebarAgentThreadsInput {
  tasks: AgentTasks;
  tabs: AgentThreadTabsState;
  activeAgentId: () => string;
  waits: () => ThreadWaits;
  openThread: (agentId: string, threadId: string) => void;
  openBeside: (agentId: string, threadId: string) => void;
  onNew?: ((agentId: string) => void) | undefined;
}

export function sidebarAgentThreads(input: SidebarAgentThreadsInput): SidebarAgentThreads | undefined {
  const { tasks, tabs } = input;
  if (!tasks.available()) return undefined;
  const editable = tasks.editable();
  return {
    generation: tasks.listGeneration(),
    threads: (agentId) => {
      const list = tasks.snapshot(agentId)?.tasks ?? [];
      const hidden = tabs.hidden();
      const waits = input.waits();
      return list
        .filter((task) => task.state !== "closed" && !hidden.has(task.id))
        .map((task) => sideThreadItem(task, taskWaitsFor(task, waits), tasks.unreadCount(task)))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    },
    openId: (agentId) => {
      if (input.activeAgentId() !== agentId) return undefined;
      const id = tabs.activeId(agentId);
      return id === MAIN_THREAD_ID ? undefined : id;
    },
    hasDraft: tabs.hasDraft,
    load: tasks.ensureTasks,
    onOpen: input.openThread,
    onNew: input.onNew,
    onRename: editable ? (agentId, threadId, title) => void tabs.rename(agentId, threadId, title) : undefined,
    onOpenBeside: input.openBeside,
    onArchive: (agentId, threadId) => void tabs.archive(agentId, threadId),
    onDelete: editable ? (agentId, threadId) => void tabs.remove(agentId, threadId) : undefined,
  };
}

export function createSideThreadWaits(tasks: AgentTasks, waits: () => ThreadWaits) {
  const agentIds = createMemo(() => {
    const { approvals, prompts, takeovers } = waits();
    return [...new Set([...approvals, ...prompts, ...takeovers].map((request) => request.agentId))];
  });
  createEffect(
    () => ({ ids: agentIds(), generation: tasks.listGeneration() }),
    ({ ids }) => {
      for (const agentId of ids) tasks.ensureTasks(agentId);
    },
  );
  return createMemo(() =>
    sidebarThreadWaits({ ...waits(), tasks: agentIds().flatMap((agentId) => tasks.snapshot(agentId)?.tasks ?? []) }),
  );
}

export function agentTabToOpen(
  tabs: AgentThreadTabsState,
  panels: Pick<ReturnType<typeof useConversationController>, "rightPanels" | "sidePanels">,
  agentId: string,
  state: SidebarAgentState | undefined,
  shown: boolean,
): string | undefined {
  const waiting = state?.kind === "waiting" ? (state.threadId ?? MAIN_THREAD_ID) : undefined;
  const beside = panels.rightPanels()[agentId] === "thread" ? panels.sidePanels.threads[agentId] : undefined;
  const onScreen = shown ? [tabs.activeId(agentId), ...tabs.sideIds(agentId).filter((id) => id === beside)] : [];
  if (waiting !== undefined && !onScreen.includes(waiting)) return waiting;
  return shown ? MAIN_THREAD_ID : undefined;
}
