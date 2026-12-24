import { type ChannelSummary, CONVERSATION_PLAN_ITEM_TYPE } from "@dani-dex/contracts/ipc";
import { type RunningJob, runningWork, type WorkAnswer, type WorkRequest } from "@dani-dex/team-client/running-work";
import type { ActivityIconKind } from "@dani-dex/ui/activity-icon";
import { MAIN_THREAD_ID } from "@dani-dex/ui/features/conversation/threads/thread-types";
import type { RunningJobFacts, SidebarRunningNow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { createMemo } from "solid-js";
import { toAgentMessage } from "../../app-message-projection";
import { keepEqualList, sameData } from "../agents/agent-runtime-snapshot";
import { backgroundWorkKey } from "../conversation/background-work-key";
import { pendingAutopilotRequests, runningJobFacts } from "../sidebar/running-now-facts";
import type { createWebAgentThreads } from "./web-agent-threads";
import type { WebWorkspace } from "./web-client-context";

export function createWebAutopilotRequests(workspace: Pick<WebWorkspace, "state">): () => WorkRequest[] {
  return createMemo((previous?: WorkRequest[]) =>
    keepEqualList(
      previous ?? [],
      pendingAutopilotRequests(
        workspace.state.agents.map((agent) => agent.id),
        (agentId) => workspace.state.conversations[agentId]?.page?.messages,
      ),
    ),
  );
}

export function createWebRunningNow(input: {
  workspace: Pick<WebWorkspace, "state" | "stepLines" | "answer" | "approve">;
  threads: () => ReturnType<typeof createWebAgentThreads> | undefined;
  channels: () => readonly ChannelSummary[];
  pausedAgentIds: () => ReadonlySet<string>;
  autopilotRequests: () => readonly WorkRequest[];
  activeTurns: () => Readonly<Record<string, string | null>>;
  activities: () => Readonly<Record<string, ActivityIconKind>>;
  openChat: (agentId: string) => void;
  openChannel: (channelId: string) => void;
  openThreads: () => void;
}): () => SidebarRunningNow | undefined {
  const { state, stepLines } = input.workspace;
  const tasksOf = (agentId: string) => input.threads()?.tasks.snapshot(agentId)?.tasks ?? [];
  const agents = createMemo(() => state.agents.filter((agent) => !input.pausedAgentIds().has(agent.id)));
  const work = createMemo(
    () =>
      runningWork({
        agents: agents(),
        channels: input.channels(),
        tasks: agents().flatMap((agent) => tasksOf(agent.id)),
        prompts: state.prompts,
        takeovers: state.takeovers,
        approvals: state.approvals,
        activeTurns: input.activeTurns(),
        helperTurns: {},
        backgroundSince: (agentId, taskId) => state.backgroundWork[backgroundWorkKey(agentId, taskId)],
        otherRequests: input.autopilotRequests(),
        attentionComplete: true,
      }),
    { equals: sameData },
  );

  function facts(job: RunningJob): RunningJobFacts {
    const { place } = job;
    const agentId = place.agentId ?? "";
    return runningJobFacts(job, {
      activity: input.activities()[agentId],
      lines: stepLines(),
      messages: state.conversations[agentId]?.page?.messages
        .filter((message) => message.itemType === CONVERSATION_PLAN_ITEM_TYPE && message.turnId === job.turnId)
        .map((message) => toAgentMessage(message, agentId)),
      task: place.kind === "thread" ? tasksOf(agentId).find((task) => task.id === place.taskId) : undefined,
    });
  }

  async function answer({ request }: WorkRequest, given: WorkAnswer): Promise<boolean> {
    if (!request) return false;
    if (given.kind === "approval") await input.workspace.approve({ requestId: request.id, decision: given.decision });
    else await input.workspace.answer({ requestId: request.id, answers: { [given.questionId]: [given.label] } });
    return true;
  }

  return () =>
    state.status === "online"
      ? {
          work: work(),
          facts,
          onOpen: (place) => {
            if (place.kind === "channel") input.openChannel(place.channelId);
            if (place.agentId === null || place.kind === "channel") return;
            input.threads()?.tabs.open(place.agentId, place.kind === "thread" ? place.taskId : MAIN_THREAD_ID);
            input.openChat(place.agentId);
          },
          onAnswer: answer,
          onSeeAll: input.threads()?.tasks.available() ? input.openThreads : undefined,
        }
      : undefined;
}
