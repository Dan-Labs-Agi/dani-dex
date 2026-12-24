import type { AgentTask } from "@dani-dex/contracts/ipc";
import { markdownPreviewText } from "@dani-dex/contracts/markdown-preview-text";
import { type WorkPlace, type WorkRequest, workPlaceKey } from "@dani-dex/team-client/running-work";
import type { AgentMessage } from "@dani-dex/ui/data";
import type { SidebarAwayRow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { isIncomingAgentMessage } from "../conversation/conversation-read-state";
import type { Absence, AwayNews } from "./away-time";

export interface AwayFacts {
  agentIds: readonly string[];
  requests: readonly WorkRequest[];
  failedTurns: Readonly<Record<string, string | undefined>>;
  tasks: readonly Pick<AgentTask, "id" | "agentId" | "title" | "state" | "outcome" | "error" | "updatedAt">[];
  messages: (agentId: string) => readonly AgentMessage[] | undefined;
  activeTurns: Readonly<Record<string, string | null>>;
}

const ANSWER_START = 600;
const OUTCOME_ORDER: readonly SidebarAwayRow["outcome"][] = ["waiting", "failed", "finished"];

function isAnswer(message: AgentMessage): boolean {
  return (
    isIncomingAgentMessage(message) &&
    (message.kind === undefined || message.kind === "text") &&
    !message.senderAgentId &&
    !message.streaming &&
    message.status !== "Stopped"
  );
}

function failureKey(agentId: string, turnId: string): string {
  return `failed:${agentId}:${turnId}`;
}

function failures(facts: AwayFacts): { agentId: string; key: string }[] {
  return facts.agentIds.flatMap((agentId) => {
    const turnId = facts.failedTurns[agentId];
    return turnId ? [{ agentId, key: failureKey(agentId, turnId) }] : [];
  });
}

export function keysWithoutTime(facts: AwayFacts): string[] {
  return [...facts.requests.map((request) => request.key), ...failures(facts).map((failure) => failure.key)];
}

interface AwayEntry {
  row: SidebarAwayRow;
  endedAt: number;
}

function timeOf(time: string | undefined): number {
  return Date.parse(time ?? "");
}

function answerStart(message: AgentMessage): string | null {
  return markdownPreviewText(message.body.slice(0, ANSWER_START)).trim() || null;
}

function waitingEntry(request: WorkRequest): AwayEntry {
  const { key, place, detail } = request;
  return { row: { key, outcome: "waiting", place, detail, request }, endedAt: 0 };
}

function newEntries(absence: Absence, facts: AwayFacts): AwayEntry[] {
  const known = new Set(absence.known);
  const entries = facts.requests.filter((request) => !known.has(request.key)).map(waitingEntry);
  const waiting = new Set(entries.map(({ row }) => workPlaceKey(row.place)));
  const add = (row: SidebarAwayRow, endedAt: number) => entries.push({ row, endedAt });
  const inAbsence = (time: string | undefined) => timeOf(time) > absence.since && timeOf(time) <= absence.until;

  const failed = new Map(failures(facts).map((failure) => [failure.agentId, failure.key]));
  for (const agentId of facts.agentIds) {
    const place: WorkPlace = { kind: "chat", agentId };
    if (waiting.has(workPlaceKey(place))) continue;
    const key = failed.get(agentId);
    if (key && !known.has(key)) {
      add({ key, outcome: "failed", place, detail: null }, absence.until);
      continue;
    }
    const activeTurn = facts.activeTurns[agentId];
    const answer = facts.messages(agentId)?.findLast((message) => {
      const ended = message.turnId ? message.turnId !== activeTurn : !activeTurn;
      return ended && inAbsence(message.createdAt) && isAnswer(message);
    });
    if (!answer) continue;
    const endedAt = timeOf(answer.createdAt);
    if (answer.status === "Failed")
      add({ key: failureKey(agentId, answer.turnId ?? ""), outcome: "failed", place, detail: null }, endedAt);
    else add({ key: workPlaceKey(place), outcome: "finished", place, detail: answerStart(answer) }, endedAt);
  }

  for (const { id, agentId, title, state, outcome, error, updatedAt } of facts.tasks) {
    if (state !== "idle" || (outcome !== "completed" && outcome !== "failed") || !inAbsence(updatedAt)) continue;
    const place: WorkPlace = { kind: "thread", agentId, taskId: id, title };
    const key = workPlaceKey(place);
    if (waiting.has(key)) continue;
    const done = outcome === "completed";
    add({ key, outcome: done ? "finished" : "failed", place, detail: done ? null : error }, timeOf(updatedAt));
  }
  return entries;
}

function heldEntry({ key, outcome, agentId, taskId, endedAt }: AwayNews, facts: AwayFacts): AwayEntry | undefined {
  if (outcome === "waiting") {
    const request = facts.requests.find((item) => item.key === key);
    return request && waitingEntry(request);
  }
  if (agentId === null || !facts.agentIds.includes(agentId)) return undefined;
  if (taskId === null) {
    const answer = facts
      .messages(agentId)
      ?.findLast((message) => timeOf(message.createdAt) === endedAt && isAnswer(message));
    const detail = outcome === "finished" && answer ? answerStart(answer) : null;
    return { row: { key, outcome, place: { kind: "chat", agentId }, detail }, endedAt };
  }
  const task = facts.tasks.find((item) => item.id === taskId);
  if (!task || task.state === "closed") return undefined;
  const detail = outcome === "failed" && timeOf(task.updatedAt) === endedAt ? task.error : null;
  return { row: { key, outcome, place: { kind: "thread", agentId, taskId, title: task.title }, detail }, endedAt };
}

function awayEntries(absence: Absence, facts: AwayFacts): AwayEntry[] {
  const added = absence.fixed ? [] : newEntries(absence, facts);
  const places = new Set(added.map(({ row }) => workPlaceKey(row.place)));
  const held = absence.news.flatMap((item) => heldEntry(item, facts) ?? []);
  return [...added, ...held.filter(({ row }) => !places.has(workPlaceKey(row.place)))].sort(
    (left, right) =>
      OUTCOME_ORDER.indexOf(left.row.outcome) - OUTCOME_ORDER.indexOf(right.row.outcome) ||
      right.endedAt - left.endedAt,
  );
}

export function awayRows(absence: Absence, facts: AwayFacts): SidebarAwayRow[] {
  return awayEntries(absence, facts).map(({ row }) => row);
}

export function awayNews(absence: Absence, facts: AwayFacts): AwayNews[] {
  return awayEntries(absence, facts).map(({ row: { key, outcome, place }, endedAt }) => ({
    key,
    outcome,
    agentId: place.agentId,
    taskId: place.kind === "thread" ? place.taskId : null,
    endedAt,
  }));
}
