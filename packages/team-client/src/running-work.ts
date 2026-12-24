import {
  AGENT_RUNTIME_TEXT_LIMIT,
  type AgentApproval,
  type AgentPromptQuestion,
  type AgentRuntimeApproval,
  type AgentTask,
  type ChannelSummary,
  MCP_ELICITATION_DECISION_QUESTION_ID,
} from "@dani-dex/contracts/ipc";
import { UI_CONFIRM_ACTION_QUESTION_ID } from "@dani-dex/contracts/ui-blocks";
import { approvalIsCut } from "./runtime-attention";

export type WorkPlace =
  | { kind: "chat"; agentId: string }
  | { kind: "thread"; agentId: string; taskId: string; title: string }
  | { kind: "channel"; agentId: string | null; channelId: string; title: string }
  | { kind: "workflow"; agentId: null; workflowId: string; title: string };

export type WorkChoice =
  | { kind: "command"; command: string; folder: string | null }
  | { kind: "options"; questionId: string; labels: string[] };

export type WorkAnswer =
  | { kind: "approval"; decision: "accept" | "decline" }
  | { kind: "option"; questionId: string; label: string };

export interface WorkRequest {
  key: string;
  reason: "question" | "approval" | "takeover";
  place: WorkPlace;
  detail: string | null;
  request?: { id: string | number; threadId: string } | undefined;
  choice?: WorkChoice | undefined;
}

export interface RunningJob {
  key: string;
  source: "turn" | "thread" | "helpers" | "background" | "channel";
  place: WorkPlace;
  turnId: string | null;
  since: number | null;
  tasks: number;
}

export interface RunningWork {
  requests: WorkRequest[];
  jobs: RunningJob[];
  more: boolean;
}

interface ThreadRequest {
  requestId: string | number;
  agentId: string;
  threadId: string;
}

export interface RunningWorkInput {
  agents: readonly { id: string; threadId: string | null }[];
  channels: readonly Pick<ChannelSummary, "id" | "name" | "archived" | "threads" | "activeTasks">[];
  tasks: readonly Pick<AgentTask, "id" | "agentId" | "threadId" | "title" | "state" | "activeTurnId">[];
  prompts: readonly (ThreadRequest & { questions: readonly AgentPromptQuestion[]; detached?: true })[];
  takeovers: readonly ThreadRequest[];
  approvals: readonly (AgentApproval | AgentRuntimeApproval)[];
  activeTurns: Readonly<Record<string, string | null>>;
  helperTurns: Readonly<Record<string, string>>;
  backgroundSince: (agentId: string, taskId: string | null) => number | undefined;
  otherRequests: readonly WorkRequest[];
  attentionComplete: boolean;
}

const PANEL_OPTIONS_LIMIT = 4;
const CHAT_ONLY_QUESTION_IDS: ReadonlySet<string> = new Set([
  UI_CONFIRM_ACTION_QUESTION_ID,
  MCP_ELICITATION_DECISION_QUESTION_ID,
]);

export function workPlaceKey(place: WorkPlace): string {
  switch (place.kind) {
    case "chat":
      return `chat:${place.agentId}`;
    case "thread":
      return `thread:${place.taskId}`;
    case "channel":
      return `channel:${place.channelId}`;
    case "workflow":
      return `workflow:${place.workflowId}`;
  }
}

function threadKey(agentId: string, threadId: string): string {
  return `${agentId}\n${threadId}`;
}

function placesByThread(input: RunningWorkInput): Map<string, WorkPlace> {
  const places = new Map<string, WorkPlace>();
  for (const task of input.tasks) {
    if (task.state === "closed") continue;
    const { agentId, id, title } = task;
    places.set(threadKey(agentId, task.threadId), { kind: "thread", agentId, taskId: id, title });
  }
  for (const agent of input.agents)
    if (agent.threadId) places.set(threadKey(agent.id, agent.threadId), { kind: "chat", agentId: agent.id });
  for (const channel of input.channels) {
    if (channel.archived) continue;
    for (const { agentId, threadId } of channel.threads ?? [])
      places.set(threadKey(agentId, threadId), {
        kind: "channel",
        agentId,
        channelId: channel.id,
        title: channel.name,
      });
  }
  return places;
}

function questionChoice(questions: readonly AgentPromptQuestion[]): WorkChoice | undefined {
  const [question, another] = questions;
  if (!question || another || question.isSecret || question.multiSelect || question.detail) return undefined;
  if (CHAT_ONLY_QUESTION_IDS.has(question.id) || question.question.length >= AGENT_RUNTIME_TEXT_LIMIT) return undefined;
  const labels = question.options?.map((option) => option.label) ?? [];
  if (labels.length === 0 || labels.length > PANEL_OPTIONS_LIMIT) return undefined;
  return { kind: "options", questionId: question.id, labels };
}

function approvalChoice(approval: AgentApproval | AgentRuntimeApproval): WorkChoice | undefined {
  const command = approval.command?.trim();
  if (approval.kind !== "command" || !command || approvalIsCut(approval)) return undefined;
  return { kind: "command", command, folder: approval.cwd };
}

export function runningWork(input: RunningWorkInput): RunningWork {
  const places = placesByThread(input);
  const requests: WorkRequest[] = [];
  const held = new Set<string>();
  const add = (
    source: ThreadRequest,
    { stops, ...facts }: Pick<WorkRequest, "reason" | "detail" | "choice"> & { stops: boolean },
  ) => {
    const thread = threadKey(source.agentId, source.threadId);
    const place = places.get(thread);
    if (!place) return;
    if (stops) held.add(thread);
    const request = { id: source.requestId, threadId: source.threadId };
    requests.push({ key: `${thread}\n${facts.reason}:${source.requestId}`, place, request, ...facts });
  };
  for (const prompt of input.prompts)
    add(prompt, {
      reason: "question",
      detail: prompt.questions[0]?.question.trim() || prompt.questions[0]?.header.trim() || null,
      choice: questionChoice(prompt.questions),
      stops: !prompt.detached,
    });
  for (const takeover of input.takeovers) add(takeover, { reason: "takeover", detail: null, stops: true });
  for (const approval of input.approvals)
    add(approval, {
      reason: "approval",
      detail: approval.reason?.trim() || approval.command?.trim() || null,
      choice: approvalChoice(approval),
      stops: true,
    });
  const agentIds = new Set(input.agents.map((agent) => agent.id));
  requests.push(...input.otherRequests.filter(({ place }) => place.agentId === null || agentIds.has(place.agentId)));

  const jobs: RunningJob[] = [];
  const run = (source: RunningJob["source"], place: WorkPlace, facts: Partial<RunningJob> = {}) =>
    jobs.push({ key: workPlaceKey(place), source, place, turnId: null, since: null, tasks: 1, ...facts });
  const threadTurns = new Set(input.tasks.flatMap((task) => (task.state === "running" ? [task.activeTurnId] : [])));
  for (const agent of input.agents) {
    if (agent.threadId && held.has(threadKey(agent.id, agent.threadId))) continue;
    const place: WorkPlace = { kind: "chat", agentId: agent.id };
    const turnId = input.activeTurns[agent.id];
    const helperTurn = input.helperTurns[agent.id];
    const since = input.backgroundSince(agent.id, null);
    if (turnId) run("turn", place, { turnId });
    else if (helperTurn && !threadTurns.has(helperTurn)) run("helpers", place, { turnId: helperTurn });
    else if (since !== undefined) run("background", place, { since });
  }
  for (const task of input.tasks) {
    if (task.state === "closed" || held.has(threadKey(task.agentId, task.threadId))) continue;
    const place: WorkPlace = { kind: "thread", agentId: task.agentId, taskId: task.id, title: task.title };
    const since = input.backgroundSince(task.agentId, task.id);
    if (task.state === "running") run("thread", place, { turnId: task.activeTurnId });
    else if (since !== undefined) run("background", place, { since });
  }
  for (const channel of input.channels) {
    if (channel.archived) continue;
    const waiting = (channel.threads ?? []).filter((thread) => held.has(threadKey(thread.agentId, thread.threadId)));
    const tasks = channel.activeTasks - waiting.length;
    if (tasks > 0)
      run("channel", { kind: "channel", agentId: null, channelId: channel.id, title: channel.name }, { tasks });
  }
  return { requests, jobs, more: !input.attentionComplete };
}
