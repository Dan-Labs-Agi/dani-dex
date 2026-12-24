import type { AgentMessage } from "@dani-dex/ui/data";
import { silentAgentAnswer } from "@dani-dex/ui/features/conversation/new-message-tally";
import { quietRunStepsRow } from "./routine-run-timeline";
import { isTurnAnswer } from "./turn-steps";

interface TurnFacts {
  answered: boolean;
  drawn: boolean;
  silent: boolean;
  thoughts: boolean;
  memory: boolean;
  traced: boolean;
}

export function turnLineId(turnId: string): string {
  return `thinking:${turnId}`;
}

export function turnsWithLine(input: {
  messages: readonly AgentMessage[];
  seenTurns: ReadonlySet<string>;
  foldedAnswerIds: ReadonlySet<string>;
  activeTurnId: string | null | undefined;
}): Set<string> {
  const turns = new Map<string, TurnFacts>();
  for (const message of input.messages) {
    if (!message.turnId) continue;
    const turn = turns.get(message.turnId) ?? {
      answered: false,
      drawn: false,
      silent: false,
      thoughts: false,
      memory: false,
      traced: input.seenTurns.has(message.turnId),
    };
    turns.set(message.turnId, turn);
    const answer = isTurnAnswer(message);
    if (answer) turn.answered = true;
    if (answer ? !input.foldedAnswerIds.has(message.id) : sentByPerson(message)) turn.drawn = true;
    if (silentAgentAnswer(message)) turn.silent = true;
    if (message.kind === "memory-changes") turn.memory = true;
    if (message.trace) turn.traced = true;
    if (message.kind === "thinking" && (message.items?.some((item) => item.trim()) || quietRunStepsRow(message)))
      turn.thoughts = true;
  }
  const shown = new Set<string>();
  for (const [turnId, { answered, drawn, silent, thoughts, memory, traced }] of turns) {
    const worked = traced || thoughts || memory;
    if ((drawn && worked) || (!answered && (memory || (thoughts && !silent)))) shown.add(turnId);
  }
  if (input.activeTurnId) shown.add(input.activeTurnId);
  return shown;
}

export function placeTurnLines(
  rows: readonly AgentMessage[],
  turns: ReadonlySet<string>,
  messages: readonly AgentMessage[],
  activeTurnId: string | null | undefined,
): AgentMessage[] {
  const quietIds = new Map(
    messages.flatMap((message) =>
      message.kind === "thinking" && message.turnId ? [[message.turnId, message.itemIds] as const] : [],
    ),
  );
  const lastRows = new Map(rows.flatMap((row, index) => (row.turnId ? [[row.turnId, index] as const] : [])));
  const startedTurns = new Set(rows.flatMap((row) => (row.turnId && startsTurn(row) ? [row.turnId] : [])));
  const droppedAttempt = (row: AgentMessage | undefined) =>
    row?.turnId !== undefined && row.turnId !== activeTurnId && !startedTurns.has(row.turnId);
  const placed = new Set<string>();
  const linesBefore = new Map<number, AgentMessage[]>();
  for (const [index, row] of rows.entries()) {
    const turnId = row.turnId;
    if (!turnId || placed.has(turnId) || !turns.has(turnId)) continue;
    const starts = startsTurn(row);
    if (starts && lastRows.get(turnId) !== index) continue;
    placed.add(turnId);
    let at = starts ? index + 1 : index;
    if (starts && turnId === activeTurnId) while (droppedAttempt(rows[at])) at += 1;
    linesBefore.set(at, [...(linesBefore.get(at) ?? []), turnLineRow(turnId, row, quietIds.get(turnId))]);
  }
  const lined = rows.flatMap((row, index) => [...(linesBefore.get(index) ?? []), row]);
  lined.push(...(linesBefore.get(rows.length) ?? []));
  const order = new Map<string, number>();
  if (activeTurnId) order.set(turnLineId(activeTurnId), messages.length);
  for (const [index, message] of messages.entries()) {
    const lineId = message.turnId === undefined ? undefined : turnLineId(message.turnId);
    if (lineId && !startsTurn(message) && (order.get(lineId) ?? messages.length) === messages.length)
      order.set(lineId, index);
    order.set(message.id, index);
  }
  for (const [index, message] of messages.entries()) {
    const turnId = message.turnId;
    if (!turnId || placed.has(turnId) || !turns.has(turnId)) continue;
    if (message.kind !== "thinking" && message.kind !== "memory-changes") continue;
    placed.add(turnId);
    const next = lined.findIndex((row) => (order.get(row.id) ?? -1) > index);
    lined.splice(next < 0 ? lined.length : next, 0, turnLineRow(turnId, message, quietIds.get(turnId)));
  }
  return lined;
}

export function turnLineRow(
  turnId: string,
  beside: Pick<AgentMessage, "time" | "createdAt">,
  itemIds?: string[],
): AgentMessage {
  return {
    id: turnLineId(turnId),
    turnId,
    author: "agent",
    kind: "thinking",
    body: "",
    time: beside.time,
    ...(beside.createdAt === undefined ? {} : { createdAt: beside.createdAt }),
    ...(itemIds === undefined ? {} : { itemIds }),
  };
}

function sentByPerson(message: AgentMessage): boolean {
  return message.author === "you" && !message.routine && !message.exchange;
}

function startsTurn(row: AgentMessage): boolean {
  if (row.steered) return false;
  return row.author === "you" || row.routine !== undefined || row.exchange?.direction === "incoming";
}
