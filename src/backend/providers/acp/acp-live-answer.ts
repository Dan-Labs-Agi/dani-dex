import type { ThreadItem } from "../../protocol";

interface OpenAnswer {
  id: string;
  text: string;
  messageChunks: number;
  lastChunkAt: number | null;
  shownLength: number;
  steeredAt: number;
  messages: readonly ThreadItem[];
}

export type AnswerPhase = "commentary" | "final_answer";

export function resentAnswer({ text, messageChunks, lastChunkAt }: OpenAnswer, phase: AnswerPhase): string | null {
  if (lastChunkAt === null) return null;
  const streamed = text.slice(0, lastChunkAt).trim();
  const last = text.slice(lastChunkAt).trim();
  if (!streamed) return null;
  const sameLine = phase === "final_answer" && messageChunks > 2;
  const repeats = sameLine ? last.includes(streamed) : `\n${last}\n`.includes(`\n${streamed}\n`);
  return repeats ? last : null;
}

export function repeatedUpdateIndex({ id, text, shownLength, steeredAt, messages }: OpenAnswer): number {
  const answer = text.trim();
  if (!answer || shownLength > 0) return -1;
  const last = messages.findLastIndex(
    (message) => message.type === "agentMessage" && message.id?.startsWith(`${id}:assistant`),
  );
  return last >= steeredAt && messages[last]?.text?.trim() === answer ? last : -1;
}
