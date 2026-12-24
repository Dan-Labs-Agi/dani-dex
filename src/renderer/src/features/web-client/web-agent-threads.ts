import type { ConversationSnapshot } from "@dani-dex/contracts/ipc";
import { guardedDecoder } from "@dani-dex/contracts/ipc-decoding";
import { AGENT_ARCHIVED_THREADS_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-archived-threads-v1";
import { AGENT_QUEUE_TASK_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-queue-task-v1";
import { AGENT_TASKS_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-tasks-v1";
import {
  AGENT_THREAD_BRANCHES_CAPABILITY,
  withAgentThreadBranches,
} from "@dani-dex/contracts/team-protocol/agent-thread-branches-v1";
import { AGENT_THREAD_FILES_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-thread-files-v1";
import { AGENT_THREAD_PAGES_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-thread-pages-v1";
import {
  AGENT_THREAD_QUEUE_CAPABILITY,
  AGENT_THREAD_QUEUE_ROUTES,
  isAgentThreadQueues,
  withAgentThreadQueues,
} from "@dani-dex/contracts/team-protocol/agent-thread-queue-v1";
import { AGENT_THREAD_READS_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-thread-reads-v1";
import { AGENT_THREAD_REPLIES_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-thread-replies-v1";
import {
  AGENT_THREAD_REQUESTS_CAPABILITY,
  AGENT_THREAD_REQUESTS_ROUTES,
  isAgentThreadRequests,
  withAgentThreadRequests,
} from "@dani-dex/contracts/team-protocol/agent-thread-requests-v1";
import { AGENT_THREADS_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-threads-v1";
import { MESSAGE_DELETE_CAPABILITY, MESSAGE_DELETE_ROUTES } from "@dani-dex/contracts/team-protocol/message-delete-v1";
import { MESSAGE_PINS_CAPABILITY } from "@dani-dex/contracts/team-protocol/message-pins-v1";
import { runTeamEffect } from "@dani-dex/team-client";
import {
  agentTaskControl,
  branchAgentThread,
  cancelQueuedMessage,
  deleteAgentThread,
  listAgentTasks,
  listAgentThreadBranches,
  listArchivedAgentTasks,
  markAgentThreadRead,
  readAgentTask,
  readAgentThreadAround,
  readAgentThreadPage,
  renameAgentThread,
  runQueuedMessageAsAgentTask,
  sendAgentTaskMessage,
  startAgentTask,
  steerQueuedMessage,
  type TeamApiRequest,
  type TeamRequestError,
} from "@dani-dex/team-client/team-api-requests";
import { Effect } from "effect";
import { onCleanup, untrack } from "solid-js";
import type { AgentTasksPort } from "../agent-tasks/agent-tasks-port";
import { createAgentTasks, isAgentTaskEvent } from "../agent-tasks/agent-tasks-state";
import { createAgentThreadTabs } from "../agent-threads/agent-thread-tabs";
import type { ThreadWaits } from "../agent-threads/conversation-threads";
import { createSideThreadWaits } from "../agent-threads/sidebar-agent-threads";
import type { WebWorkspace } from "./web-client-context";

export function withoutPreviewUrls(snapshot: ConversationSnapshot): ConversationSnapshot {
  return {
    ...snapshot,
    messages: snapshot.messages.map((message) =>
      message.attachments
        ? { ...message, attachments: message.attachments.map((attachment) => ({ ...attachment, previewUrl: null })) }
        : message,
    ),
  };
}

const decodeThreadQueues = guardedDecoder(isAgentThreadQueues, "agent thread queue response");
const decodeThreadRequests = guardedDecoder(isAgentThreadRequests, "agent thread requests response");

function webAgentTasksPort(
  request: () => TeamApiRequest,
  branchable: () => boolean,
  queued: () => boolean,
  requested: () => boolean,
): AgentTasksPort {
  const run = async <A>(call: (request: TeamApiRequest) => Effect.Effect<A, TeamRequestError>) =>
    runTeamEffect(call(request()).pipe(Effect.mapError((error) => error.cause)));
  const readQueues = (agentId: string) =>
    request()("POST", AGENT_THREAD_QUEUE_ROUTES.list, decodeThreadQueues, { agentId });
  const queue: NonNullable<AgentTasksPort["queue"]> = {
    cancelQueuedMessage: (input) => run((host) => cancelQueuedMessage(host, input)),
    steerQueuedMessage: (input) => run((host) => steerQueuedMessage(host, input)),
    reorderQueue: async ({ agentId, taskId, deliveryIds }) => {
      if (taskId === undefined) return;
      await request()("POST", AGENT_THREAD_QUEUE_ROUTES.reorder, () => undefined, { agentId, taskId, deliveryIds });
    },
  };
  return {
    listTasks: async (agentId) => {
      const snapshot = await run((host) =>
        untrack(branchable)
          ? Effect.gen(function* () {
              const tasks = yield* listAgentTasks(host, agentId);
              return withAgentThreadBranches(tasks, yield* listAgentThreadBranches(host, agentId));
            })
          : listAgentTasks(host, agentId),
      );
      const withRequests = untrack(requested)
        ? withAgentThreadRequests(
            snapshot,
            await request()("POST", AGENT_THREAD_REQUESTS_ROUTES.list, decodeThreadRequests, { agentId }),
          )
        : snapshot;
      return untrack(queued) ? withAgentThreadQueues(withRequests, await readQueues(agentId)) : withRequests;
    },
    get queue() {
      return queued() ? queue : undefined;
    },
    listArchivedTasks: (input) => run((host) => listArchivedAgentTasks(host, input)),
    readTask: (input) => run((host) => readAgentTask(host, input).pipe(Effect.map(withoutPreviewUrls))),
    readTaskPage: (input) =>
      run((host) =>
        readAgentThreadPage(host, input).pipe(
          Effect.map((page) => ({ ...page, conversation: withoutPreviewUrls(page.conversation) })),
        ),
      ),
    readTaskAround: (input) =>
      run((host) =>
        readAgentThreadAround(host, input).pipe(
          Effect.map((part) => ({ ...part, conversation: withoutPreviewUrls(part.conversation) })),
        ),
      ),
    startTask: (input) => run((host) => startAgentTask(host, input)),
    sendToTask: (input) => run((host) => sendAgentTaskMessage(host, input)),
    stopTask: (input) => run((host) => agentTaskControl(host, "stop", input)),
    closeTask: (input) => run((host) => agentTaskControl(host, "close", input)),
    reopenTask: (input) => run((host) => agentTaskControl(host, "reopen", input)),
    renameTask: (input) => run((host) => renameAgentThread(host, input)),
    deleteTask: (input) => run((host) => deleteAgentThread(host, input)),
    markTaskRead: (input) => run((host) => markAgentThreadRead(host, input)),
    branchTask: (input) => run((host) => branchAgentThread(host, input)),
    runQueuedMessageAsTask: (input) => run((host) => runQueuedMessageAsAgentTask(host, input)),
    deleteTaskMessage: async ({ agentId, taskId, messageId }) => {
      await request()("POST", MESSAGE_DELETE_ROUTES.task, () => undefined, { agentId, taskId, messageId });
    },
  };
}

export function createWebAgentThreads(options: {
  workspace: Pick<WebWorkspace, "state" | "onHostEvent">;
  hostId: string;
  request: () => TeamApiRequest;
}) {
  const { workspace, hostId } = options;
  const branchable = () => workspace.state.capabilities.includes(AGENT_THREAD_BRANCHES_CAPABILITY);
  const queued = () => workspace.state.capabilities.includes(AGENT_THREAD_QUEUE_CAPABILITY);
  const requested = () => workspace.state.capabilities.includes(AGENT_THREAD_REQUESTS_CAPABILITY);
  const port = webAgentTasksPort(options.request, branchable, queued, requested);
  const tasks = createAgentTasks({
    port: () => port,
    activeAgentId: () => workspace.state.selectedId ?? undefined,
    queuedMessageMovable: () => workspace.state.capabilities.includes(AGENT_QUEUE_TASK_CAPABILITY),
    available: () => workspace.state.capabilities.includes(AGENT_TASKS_CAPABILITY),
    connected: () => workspace.state.status === "online",
    editable: () => workspace.state.capabilities.includes(AGENT_THREADS_CAPABILITY),
    readable: () => workspace.state.capabilities.includes(AGENT_THREAD_READS_CAPABILITY),
    branchable,
    filesAccepted: () => workspace.state.capabilities.includes(AGENT_THREAD_FILES_CAPABILITY),
    repliable: () => workspace.state.capabilities.includes(AGENT_THREAD_REPLIES_CAPABILITY),
    messageDeletable: () => workspace.state.capabilities.includes(MESSAGE_DELETE_CAPABILITY),
    pageable: () => workspace.state.capabilities.includes(AGENT_THREAD_PAGES_CAPABILITY),
    aroundReadable: () => workspace.state.capabilities.includes(MESSAGE_PINS_CAPABILITY),
    archivedPageable: () => workspace.state.capabilities.includes(AGENT_ARCHIVED_THREADS_CAPABILITY),
    reloadKey: () => null,
  });
  const tabs = createAgentThreadTabs({
    serverId: () => hostId,
    activeAgentId: () => workspace.state.selectedId ?? undefined,
    tasks,
  });
  onCleanup(
    workspace.onHostEvent((event) => {
      if (workspace.state.host?.hostId !== hostId) return;
      if (event.type === "runtime-snapshot") tasks.reload();
      else if (event.type === "agent-task-conversation")
        tasks.applyEvent({ ...event, snapshot: withoutPreviewUrls(event.snapshot) });
      else if (isAgentTaskEvent(event)) tasks.applyEvent(event);
    }),
  );
  const waits = (): ThreadWaits => ({
    approvals: workspace.state.approvals,
    prompts: workspace.state.prompts,
    takeovers: workspace.state.takeovers,
  });
  return { tasks, tabs, waits, threadWaits: createSideThreadWaits(tasks, waits) };
}
