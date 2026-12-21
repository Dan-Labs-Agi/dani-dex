import type { ConversationMessageSender } from "@openbot/contracts/ipc";
import { sourceText } from "@openbot/i18n/source";
import type { OperatorBoard, OperatorEvent, OperatorGoal, OperatorSend } from "./operator-board";

export const AUTOMATION_MESSAGE_PREFIX = "automation:";

export interface OperatorChatOrigin {
  agentId: string;
  taskId: string | null;
}

export interface OperatorChat {
  claim(origin: OperatorChatOrigin, text: string): (() => Promise<string>) | null;
}

export interface OperatorPost {
  threadId: string | null;
  agentName: string;
}

export interface OperatorNotice {
  kind: "question" | "approval";
  agentId: string;
  agentName: string;
  threadId: string | null;
}

export interface OperatorSpendLine {
  today: number;
  total: number;
  capDay: number;
  capTotal: number;
}

const APPROVE_WORDS = new Set(["yes", "y", "send"]);
const DENY_WORDS = new Set(["no", "n", "cancel"]);

export function parseApprovalReply(text: string): "approve" | "deny" | null {
  const word = text.trim().toLowerCase();
  if (APPROVE_WORDS.has(word)) return "approve";
  if (DENY_WORDS.has(word)) return "deny";
  return null;
}

export function isOperatorOwner(input: {
  sender: ConversationMessageSender | undefined;
  clientMessageId: string | undefined;
  remotePerson: ((personId: string) => boolean) | undefined;
}): boolean {
  if (input.clientMessageId?.startsWith(AUTOMATION_MESSAGE_PREFIX)) return false;
  if (input.sender === undefined) return true;
  return input.remotePerson !== undefined && !input.remotePerson(input.sender.id);
}

function fenced(value: string): string {
  const longest = Math.max(2, ...Array.from(value.matchAll(/`+/gu), (match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${value}\n${fence}`;
}

function oneLine(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

function sentTo(send: OperatorSend): string {
  return sourceText("status.agent.operatorSentTo", { app: send.app, recipient: send.recipient });
}

export function operatorEventText(event: OperatorEvent): string {
  switch (event.kind) {
    case "sent":
      return sourceText("status.agent.operatorSent", { app: event.send.app, recipient: event.send.recipient });
    case "question":
      return sourceText("status.agent.operatorQuestion", { id: event.goalId, question: event.text });
    case "approval":
      return sourceText("status.agent.operatorApproval", {
        id: event.goalId,
        app: event.send.app,
        recipient: event.send.recipient,
        message: fenced(event.send.subject ? `${event.send.subject}\n\n${event.send.body}` : event.send.body),
      });
    case "finished":
      return sourceText(event.status === "done" ? "status.agent.operatorGoalDone" : "status.agent.operatorGoalClosed", {
        id: event.goalId,
        text: oneLine(event.text),
      });
  }
}

function goalLine(goal: OperatorGoal, events: readonly OperatorEvent[]): string {
  const own = events.filter((event) => event.goalId === goal.id);
  const state =
    goal.status === "done"
      ? sourceText("status.agent.operatorStateDone")
      : goal.status === "closed"
        ? sourceText("status.agent.operatorStateClosed")
        : own.some((event) => event.kind === "question" || event.kind === "approval")
          ? sourceText("status.agent.operatorStateWaiting")
          : sourceText("status.agent.operatorStateOpen");
  const sent = own.flatMap((event) => (event.kind === "sent" ? [sentTo(event.send)] : []));
  return `- #${goal.id} ${oneLine(goal.text)}: ${[state, ...sent].join(", ")}`;
}

const money = (usd: number) => `$${usd.toFixed(2)}`;

export function operatorGoalsText(board: OperatorBoard, spend: OperatorSpendLine | null): string {
  return [
    board.goals.length > 0 ? sourceText("status.agent.operatorGoals") : sourceText("status.agent.operatorNoGoals"),
    board.goals.map((goal) => goalLine(goal, board.events)).join("\n"),
    board.stopped ? sourceText("status.agent.operatorStopped", { reason: board.stopped }) : "",
    spend
      ? sourceText("status.agent.operatorSpend", {
          today: money(spend.today),
          capDay: money(spend.capDay),
          total: money(spend.total),
          capTotal: money(spend.capTotal),
        })
      : "",
  ]
    .filter((part) => part !== "")
    .join("\n\n");
}
