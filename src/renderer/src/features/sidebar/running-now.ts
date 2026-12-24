import type { ChannelSummary } from "@dani-dex/contracts/ipc";
import {
  type RunningJob,
  runningWork,
  type WorkAnswer,
  type WorkPlace,
  type WorkRequest,
} from "@dani-dex/team-client/running-work";
import type { ActivityIconKind } from "@dani-dex/ui/activity-icon";
import { MAIN_THREAD_ID } from "@dani-dex/ui/features/conversation/threads/thread-types";
import type { RunningJobFacts, SidebarRunningNow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { useNavigation } from "../../navigation";
import { useTurns } from "../../turns";
import { useAgentTasks } from "../agent-tasks/agent-tasks-context";
import type { ThreadWaits } from "../agent-threads/conversation-threads";
import { sameData } from "../agents/agent-runtime-snapshot";
import { useAgents } from "../agents/agents-context";
import { useChannels } from "../channels/channels-context";
import { backgroundWorkKey } from "../conversation/background-work-key";
import { useConversation } from "../conversation/conversation-context";
import { useServers } from "../servers/servers-context";
import { useWindowPage } from "../window/window-page-context";
import { createWorkflowRequests } from "../workflows/workflow-requests";
import { runningJobFacts } from "./running-now-facts";

const LOAD_LISTS_MS = 5_000;

export function createRunningNow(input: {
  channels: () => readonly ChannelSummary[];
  waits: () => ThreadWaits;
  autopilotRequests: () => readonly WorkRequest[];
  activities: () => Readonly<Record<string, ActivityIconKind>>;
}): () => SidebarRunningNow {
  const { agentList, userPausedAgentIds } = useAgents();
  const { activeServer } = useServers();
  const { conversations } = useConversation();
  const { selectAgent } = useNavigation();
  const {
    attentionComplete,
    activeTurns,
    subagentTurns,
    backgroundWork,
    turnStepLines,
    answerPromptRequest,
    respondToApprovalRequest,
  } = useTurns();
  const agentTasks = useAgentTasks();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const workflowRequests = createWorkflowRequests(activeServer);

  const workingAgents = createMemo(() => agentList().filter((agent) => !userPausedAgentIds().has(agent.id)));
  const [listsDue, setListsDue] = createSignal(false);
  onSettled(() => {
    const timer = window.setTimeout(() => setListsDue(true), LOAD_LISTS_MS);
    return () => window.clearTimeout(timer);
  });
  createEffect(
    () => ({
      agentIds: listsDue() && agentTasks.available() ? workingAgents().map((agent) => agent.id) : [],
      generation: agentTasks.listGeneration(),
    }),
    ({ agentIds }) => {
      for (const agentId of agentIds) agentTasks.ensureTasks(agentId);
    },
  );

  const work = createMemo(
    () => {
      const { prompts, takeovers, approvals } = input.waits();
      return runningWork({
        agents: workingAgents(),
        channels: input.channels(),
        tasks: workingAgents().flatMap((agent) => agentTasks.snapshot(agent.id)?.tasks ?? []),
        prompts,
        takeovers,
        approvals,
        activeTurns: activeTurns(),
        helperTurns: subagentTurns(),
        backgroundSince: (agentId, taskId) => backgroundWork()[backgroundWorkKey(agentId, taskId)],
        otherRequests: [...input.autopilotRequests(), ...workflowRequests()],
        attentionComplete: attentionComplete(),
      });
    },
    { equals: sameData },
  );

  function facts(job: RunningJob): RunningJobFacts {
    const { place } = job;
    const agentId = place.agentId ?? "";
    return runningJobFacts(job, {
      activity: input.activities()[agentId],
      lines: turnStepLines(),
      messages: conversations[agentId]?.messages,
      task:
        place.kind === "thread"
          ? agentTasks.snapshot(agentId)?.tasks.find((task) => task.id === place.taskId)
          : undefined,
    });
  }

  function open(place: WorkPlace): void {
    switch (place.kind) {
      case "chat":
        selectAgent(place.agentId, MAIN_THREAD_ID);
        return;
      case "thread":
        selectAgent(place.agentId, place.taskId);
        return;
      case "channel":
        windowPage.showAgents();
        void channels.open(place.channelId);
        return;
      case "workflow": {
        const server = activeServer();
        if (server) windowPage.openWorkflows(null, { serverId: server.id, workflowId: place.workflowId });
      }
    }
  }

  async function answer({ place, request }: WorkRequest, given: WorkAnswer): Promise<boolean> {
    if (!request || place.agentId === null) return false;
    return given.kind === "approval"
      ? respondToApprovalRequest(place.agentId, request.id, given.decision)
      : answerPromptRequest(place.agentId, request.threadId, request.id, { [given.questionId]: [given.label] });
  }

  return () => ({
    work: work(),
    facts,
    onOpen: open,
    onAnswer: answer,
    onSeeAll: agentTasks.available() ? () => windowPage.openTasks(null) : undefined,
  });
}
