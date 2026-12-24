import type { AgentMessage } from "@dani-dex/ui/data";
import { clearTextLength } from "@dani-dex/ui/features/conversation/streaming-text";
import { createEffect, createSignal, onCleanup, untrack } from "solid-js";

const STALE_STREAM_MS = 3_000;
const SINGLE_TOKEN = /^\s*[!-~]*\s*$/u;
const READABLE_TEXT = /[\p{L}\p{N}][^\p{L}\p{N}]*[\p{L}\p{N}]/u;

export function heldWhileWritten(message: AgentMessage): boolean {
  return (
    message.author === "agent" &&
    message.streaming === true &&
    message.kind === "text" &&
    !message.imageGeneration &&
    !message.videoGeneration
  );
}

function showsWhileWritten(text: string): boolean {
  return READABLE_TEXT.test(text) && !SINGLE_TOKEN.test(text);
}

function oneSpaced(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

function repeatsUpdate(message: AgentMessage, turnRows: readonly AgentMessage[]): boolean {
  const written = oneSpaced(message.body);
  return turnRows.some(
    (row) => row.id !== message.id && row.itemType === "commentary" && oneSpaced(row.body).startsWith(written),
  );
}

function mayEndQuietly(turnRows: readonly AgentMessage[]): boolean {
  const fromRoutineOrTeammate = (row: AgentMessage) =>
    row.routine !== undefined || (row.exchange?.direction === "incoming" && !row.exchange.replyToMessageId);
  return (
    turnRows.some(fromRoutineOrTeammate) && !turnRows.some((row) => row.author === "you" && !fromRoutineOrTeammate(row))
  );
}

export function createTurnStreamHold(
  activeTurnId: () => string | null | undefined,
): (message: AgentMessage, rows: () => readonly AgentMessage[]) => boolean {
  const [endingTurnIds, setEndingTurnIds] = createSignal<ReadonlySet<string>>(new Set<string>());
  const endingTimers = new Set<ReturnType<typeof setTimeout>>();
  let lastTurnId = untrack(activeTurnId) ?? undefined;
  createEffect(activeTurnId, (turnId) => {
    const ended = lastTurnId;
    lastTurnId = turnId ?? undefined;
    if (!ended || ended === turnId) return;
    setEndingTurnIds((ids) => new Set(ids).add(ended));
    const timer = setTimeout(() => {
      endingTimers.delete(timer);
      setEndingTurnIds((ids) => new Set([...ids].filter((id) => id !== ended)));
    }, STALE_STREAM_MS);
    endingTimers.add(timer);
  });
  onCleanup(() => {
    for (const timer of endingTimers) clearTimeout(timer);
  });
  return (message, rows) => {
    if (!heldWhileWritten(message)) return false;
    const { turnId } = message;
    const running =
      turnId === undefined
        ? Boolean(activeTurnId()) || endingTurnIds().size > 0
        : turnId === activeTurnId() || endingTurnIds().has(turnId);
    if (!running) return false;
    if (!showsWhileWritten(message.body.slice(0, clearTextLength(message.body)))) return true;
    const turnRows = rows().filter((row) => row.turnId === turnId);
    return repeatsUpdate(message, turnRows) || mayEndQuietly(turnRows);
  };
}
