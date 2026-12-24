import {
  CONVERSATION_PLAN_ITEM_TYPE,
  CONVERSATION_SUBAGENTS_ITEM_TYPE,
  type ConversationMessage,
  type ConversationSnapshot,
} from "@dani-dex/contracts/ipc";
import { isString } from "@dani-dex/contracts/runtime-values";

export function dropPlaceholderAnswers(snapshot: ConversationSnapshot, turnId: string): void {
  for (let index = snapshot.messages.length - 1; index >= 0; index -= 1) {
    const message = snapshot.messages[index];
    if (message?.author !== "assistant" || message.turnId !== turnId) continue;
    if (
      message.itemType === "commentary" ||
      message.itemType === "question_prompt" ||
      message.itemType === CONVERSATION_PLAN_ITEM_TYPE ||
      message.itemType === CONVERSATION_SUBAGENTS_ITEM_TYPE
    )
      continue;
    if (message.attachments?.length || message.imageGeneration || message.videoGeneration) continue;
    if (!message.text.trim() || /[\p{L}\p{N}]/u.test(message.text)) continue;
    snapshot.messages.splice(index, 1);
  }
}

export function isEmptyAttemptText(message: ConversationMessage | undefined, turnId: string): boolean {
  return (
    message?.author === "assistant" &&
    message.turnId === turnId &&
    (message.itemType === "agentMessage" || message.itemType === "commentary") &&
    !message.text.trim() &&
    !message.attachments?.length &&
    !message.imageGeneration &&
    !message.videoGeneration
  );
}

export function isRepeatedWork(item: {
  type?: unknown;
  phase?: unknown;
  text?: unknown;
  failureReport?: unknown;
}): boolean {
  if (item.type === "userMessage" || item.type === "reasoning" || item.type === "contextCompaction") return false;
  if (item.type !== "agentMessage") return true;
  if (item.failureReport === true) return false;
  return item.phase !== "commentary" && hasText(item);
}

export function isEmptyAnswer(item: { type?: unknown; phase?: unknown; text?: unknown }): boolean {
  return item.type === "agentMessage" && item.phase !== "commentary" && !hasText(item);
}

function hasText(item: { text?: unknown }): boolean {
  return isString(item.text) && item.text.trim() !== "";
}
