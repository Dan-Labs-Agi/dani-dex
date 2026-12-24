import type { AgentTask } from "@dani-dex/contracts/ipc";
import { markdownPreviewText } from "@dani-dex/contracts/markdown-preview-text";
import { type WorkPlace, type WorkRequest, workPlaceKey } from "@dani-dex/team-client/running-work";
import type { AgentMessage } from "@dani-dex/ui/data";
import type { SidebarAwayRow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { isIncomingAgentMessage } from "../conversation/conversation-read-state";
import type { Absence } from "./away-time";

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

export function awayRows(absence: Absence, facts: AwayFacts): SidebarAwayRow[] {
  const known = new Set(absence.known);
  const timed: { row: SidebarAwayRow; endedAt: number }[] = [];
  const add = (row: SidebarAwayRow, endedAt: number) => timed.push({ row, endedAt });
  const waiting = new Set<string>();
  const inAbsence = (time: string | undefined) => {
    const at = Date.parse(time ?? "");
    return at > absence.since && at <= absence.until;
  };

  for (const request of facts.requests) {
    if (known.has(request.key)) continue;
    waiting.add(workPlaceKey(request.place));
    add({ key: request.key, outcome: "waiting", place: request.place, detail: request.detail, request }, 0);
  }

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
    const endedAt = Date.parse(answer.createdAt ?? "");
    if (answer.status === "Failed")
      add({ key: failureKey(agentId, answer.turnId ?? ""), outcome: "failed", place, detail: null }, endedAt);
    else {
      const detail = markdownPreviewText(answer.body.slice(0, ANSWER_START)).trim() || null;
      add({ key: workPlaceKey(place), outcome: "finished", place, detail }, endedAt);
    }
  }

  for (const { id, agentId, title, state, outcome, error, updatedAt } of facts.tasks) {
    if (state !== "idle" || (outcome !== "completed" && outcome !== "failed") || !inAbsence(updatedAt)) continue;
    const place: WorkPlace = { kind: "thread", agentId, taskId: id, title };
    const key = workPlaceKey(place);
    if (waiting.has(key)) continue;
    const done = outcome === "completed";
    add({ key, outcome: done ? "finished" : "failed", place, detail: done ? null : error }, Date.parse(updatedAt));
  }

  return timed
    .sort(
      (left, right) =>
        OUTCOME_ORDER.indexOf(left.row.outcome) - OUTCOME_ORDER.indexOf(right.row.outcome) ||
        right.endedAt - left.endedAt,
    )
    .flatMap(({ row }) => (!absence.news || absence.news.includes(row.key) ? [row] : []));
}
