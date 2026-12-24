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

export function createTurnStreamHold(
  activeTurnId: () => string | null | undefined,
): (message: AgentMessage) => boolean {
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
  return (message) =>
    heldWhileWritten(message) &&
    !showsWhileWritten(message.body.slice(0, clearTextLength(message.body))) &&
    (message.turnId === undefined
      ? Boolean(activeTurnId()) || endingTurnIds().size > 0
      : message.turnId === activeTurnId() || endingTurnIds().has(message.turnId));
}
