import type { ConversationMessage } from "./ipc-conversation-messages";

export type AutopilotCommand =
  | { kind: "show" }
  | { kind: "clear" }
  | { kind: "reset" }
  | { kind: "stop"; id: number | null }
  | { kind: "add"; text: string };

export const AUTOPILOT_SEND_ACTION = "yes";
export const AUTOPILOT_CANCEL_ACTION = "no";

export function autopilotRequestBlockId(goalId: number, approvalId: number): string {
  return `autopilot:${goalId}:${approvalId}`;
}

export function autopilotRequestReply(blockId: string, actionId: string): string | null {
  const goalId = /^autopilot:(\d+):\d+$/u.exec(blockId)?.[1];
  if (!goalId || (actionId !== AUTOPILOT_SEND_ACTION && actionId !== AUTOPILOT_CANCEL_ACTION)) return null;
  return `${actionId} #${goalId}`;
}

export type AutopilotSetupPlace = "providers" | "apps";

const SETUP_ITEM_TYPE_PREFIX = "autopilot-setup:";

export function autopilotSetupItemType(place: AutopilotSetupPlace): string {
  return `${SETUP_ITEM_TYPE_PREFIX}${place}`;
}

export function autopilotSetupEvent(message: ConversationMessage): { place: AutopilotSetupPlace } | null {
  if (message.author !== "system" || message.source !== "system" || message.status !== "completed") return null;
  if (!message.itemType?.startsWith(SETUP_ITEM_TYPE_PREFIX)) return null;
  const place = message.itemType.slice(SETUP_ITEM_TYPE_PREFIX.length);
  return place === "providers" || place === "apps" ? { place } : null;
}

const AUTOPILOT = /^\s*\/autopilot(?:\s+([\s\S]*))?$/u;
const STOP = /^stop(?:\s+#?(\d+))?$/iu;

export function parseAutopilotCommand(text: string): AutopilotCommand | null {
  const match = AUTOPILOT.exec(text);
  if (!match) return null;
  const rest = (match[1] ?? "").trim();
  if (rest === "") return { kind: "show" };
  if (/^clear$/iu.test(rest)) return { kind: "clear" };
  if (/^reset$/iu.test(rest)) return { kind: "reset" };
  const stop = STOP.exec(rest);
  if (stop) return { kind: "stop", id: stop[1] ? Number(stop[1]) : null };
  return { kind: "add", text: rest };
}
