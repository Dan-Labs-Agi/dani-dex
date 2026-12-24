import type { ThreadItem } from "../../protocol";

interface OpenAnswer {
  id: string;
  text: string;
  lastChunkAt: number | null;
  shownLength: number;
  messages: readonly ThreadItem[];
}

export function resentAnswer({ text, lastChunkAt }: OpenAnswer): string | null {
  if (lastChunkAt === null) return null;
  const streamed = text.slice(0, lastChunkAt).trim();
  const last = text.slice(lastChunkAt).trim();
  if (!streamed || last.length < streamed.length) return null;
  return `\n${last}\n`.includes(`\n${streamed}\n`) ? last : null;
}

export function repeatedUpdateIndex({ id, text, shownLength, messages }: OpenAnswer): number {
  const answer = text.trim();
  if (!answer || shownLength > 0) return -1;
  return messages.findLastIndex(
    (message) =>
      message.type === "agentMessage" && message.id?.startsWith(`${id}:assistant`) && message.text?.trim() === answer,
  );
}
