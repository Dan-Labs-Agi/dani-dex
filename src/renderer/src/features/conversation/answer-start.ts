import type { AgentMessage } from "@dani-dex/ui/data";
import type { VirtualItem } from "@tanstack/virtual-core";

const NEW_ROWS_LIMIT = 8;
const ANSWER_START_GAP_PX = 16;

export function newAnswerAtEnd(
  rows: readonly AgentMessage[],
  drawnBefore: ReadonlyMap<VirtualItem["key"], number>,
  rowKey: (message: AgentMessage) => string,
): AgentMessage | undefined {
  let answer: AgentMessage | undefined;
  for (let index = rows.length - 1; index >= Math.max(0, rows.length - NEW_ROWS_LIMIT); index -= 1) {
    const row = rows[index];
    if (!row) return undefined;
    if (drawnBefore.has(row.id) || drawnBefore.has(rowKey(row))) return answer;
    if (row.author === "agent" && row.kind === "text" && row.itemType !== "commentary") answer = row;
  }
  return undefined;
}

export function answerStartOffset(element: HTMLDivElement, messageId: string): number | undefined {
  const marker = element.querySelector<HTMLElement>(`[data-chat-search-message="${CSS.escape(messageId)}"]`);
  const row = marker?.closest<HTMLElement>(".virtual-chat-row") ?? marker;
  if (!row) return undefined;
  const above = row.previousElementSibling;
  const start = above?.querySelector(".work-line") ? above : row;
  const top = start.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop;
  return Math.max(0, top - ANSWER_START_GAP_PX);
}
