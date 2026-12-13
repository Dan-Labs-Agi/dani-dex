import type { SessionNotification, SessionUpdate } from "@agentclientprotocol/sdk";

export interface ShownTail {
  readonly text: string;
  readonly thought: string;
}

export const EMPTY_SHOWN_TAIL: ShownTail = { text: "", thought: "" };

export function contentMessageId(update: SessionNotification["update"]): string | null {
  if (!("messageId" in update) || typeof update.messageId !== "string" || update.messageId.length === 0) return null;
  return update.messageId;
}

export function shownEntryId(update: SessionUpdate, toolCallKey?: (toolCallId: string) => string): string | null {
  if (update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update")
    return toolCallKey ? toolCallKey(update.toolCallId) : update.toolCallId;
  if (update.sessionUpdate === "agent_message_chunk" || update.sessionUpdate === "agent_thought_chunk")
    return update.content.type === "text" && update.content.text ? contentMessageId(update) : null;
  return null;
}

export function withShownText(tail: ShownTail, update: SessionUpdate): ShownTail {
  if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text")
    return { ...tail, text: tail.text + update.content.text };
  if (update.sessionUpdate === "agent_thought_chunk" && update.content.type === "text")
    return { ...tail, thought: tail.thought + update.content.text };
  return tail;
}

export function withLoadedMessageIds(
  updates: readonly SessionUpdate[],
  toolCallKey: (toolCallId: string) => string,
): SessionUpdate[] {
  let afterTool: string | null = null;
  let chunks = 0;
  return updates.map((update) => {
    if (update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update") {
      afterTool = toolCallKey(update.toolCallId);
      chunks = 0;
      return update;
    }
    if (
      afterTool === null ||
      (update.sessionUpdate !== "agent_message_chunk" && update.sessionUpdate !== "agent_thought_chunk") ||
      contentMessageId(update) !== null
    )
      return update;
    chunks += 1;
    return { ...update, messageId: `loaded:${afterTool}:${chunks}` };
  });
}

export function afterShownTail(updates: readonly SessionUpdate[], start: number, tail: ShownTail): number {
  const shown = { text: compactText(tail.text), thought: compactText(tail.thought) };
  const matched = { text: "", thought: "" };
  for (const [offset, update] of updates.slice(start).entries()) {
    if (matched.text.length >= shown.text.length && matched.thought.length >= shown.thought.length)
      return start + offset;
    if (update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update") return start + offset;
    const chunk =
      update.sessionUpdate === "agent_message_chunk" || update.sessionUpdate === "agent_thought_chunk" ? update : null;
    if (chunk?.content.type !== "text") continue;
    const kind = chunk.sessionUpdate === "agent_message_chunk" ? "text" : "thought";
    const next = matched[kind] + compactText(chunk.content.text);
    if (!shown[kind].startsWith(next)) return start + offset;
    matched[kind] = next;
  }
  return updates.length;
}

function compactText(text: string): string {
  return text.replace(/\s+/gu, "");
}

export function replayedText(updates: readonly SessionUpdate[], messageId: string): string {
  return updates
    .map((update) =>
      update.sessionUpdate === "agent_message_chunk" &&
      update.content.type === "text" &&
      contentMessageId(update) === messageId
        ? update.content.text
        : "",
    )
    .join("");
}
