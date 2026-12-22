import {
  AUTOPILOT_CANCEL_ACTION,
  AUTOPILOT_SEND_ACTION,
  autopilotRequestBlockId,
} from "@openbot/contracts/agent-autopilot-command";
import type { ConversationMessageSender } from "@openbot/contracts/ipc";
import {
  type ConversationUiBlock,
  normalizeConversationUiBlock,
  UI_BLOCK_LIMITS,
  UI_BLOCK_VERSION,
} from "@openbot/contracts/ui-blocks";
import { sourceText } from "@openbot/i18n/source";
import type { OperatorBoard, OperatorEvent, OperatorGoal, OperatorSend } from "./operator-board";

export interface OperatorChatOrigin {
  agentId: string;
  taskId: string | null;
}

export interface OperatorLatest {
  messageId: string | null;
  busy: boolean;
}

export type OperatorRole = "owner" | "signed-out" | null;

export interface OperatorClaimInput {
  origin: OperatorChatOrigin;
  text: string;
  role: OperatorRole;
  replyTo: boolean;
  latest: () => OperatorLatest;
}

export interface OperatorChat {
  claim(input: OperatorClaimInput): (() => Promise<string>) | null;
}

export interface OperatorPost {
  threadId: string | null;
  agentName: string;
  messageId: string;
  rowId: string | null;
}

export interface OperatorPrompt {
  key: string;
  kind: "question" | "approval";
  id: number;
  goalId: number;
  rowId: string | null;
  cardId: string | null;
}

export interface OperatorAnswer {
  prompt: OperatorPrompt;
  action: "approve" | "deny" | "answer";
  text: string;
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

const OWNER_DECLINED = "You did not want this message sent. What should change?";
const APPROVE_WORDS = new Set(["yes", "y", "send"]);
const DENY_WORDS = new Set(["no", "n", "cancel"]);

export function parseApprovalReply(text: string): "approve" | "deny" | null {
  const word = text.trim().toLowerCase();
  if (APPROVE_WORDS.has(word)) return "approve";
  if (DENY_WORDS.has(word)) return "deny";
  return null;
}

export function operatorSendRole(
  local: boolean,
  sender: ConversationMessageSender | undefined,
  remotePerson: ((personId: string) => boolean) | undefined,
): OperatorRole {
  if (!local) return null;
  if (sender === undefined) return "signed-out";
  return remotePerson !== undefined && !remotePerson(sender.id) ? "owner" : null;
}

export function operatorListens(input: Pick<OperatorClaimInput, "role" | "replyTo">): boolean {
  return input.role !== null && !input.replyTo;
}

const DECISION = /^\s*(yes|y|send|no|n|cancel)\s+#(\d+)\s*$/iu;
const ANSWER = /^\s*answer\s+#(\d+)\s+([\s\S]*\S)\s*$/iu;

export function pickOperatorAnswer(
  text: string,
  prompts: readonly OperatorPrompt[],
  latest: () => OperatorLatest,
): OperatorAnswer | null {
  const decision = DECISION.exec(text);
  if (decision) {
    const prompt = prompts.findLast((item) => item.kind === "approval" && item.goalId === Number(decision[2]));
    const action = parseApprovalReply(decision[1] ?? "");
    return prompt && action ? { prompt, action, text: "" } : null;
  }
  const answer = ANSWER.exec(text);
  if (answer) {
    const prompt = prompts.findLast((item) => item.kind === "question" && item.goalId === Number(answer[1]));
    return prompt ? { prompt, action: "answer", text: answer[2] ?? "" } : null;
  }
  const [only, ...more] = prompts;
  if (!only || more.length > 0 || only.rowId === null || text.trimStart().startsWith("/")) return null;
  const { messageId, busy } = latest();
  if (busy || messageId !== only.rowId) return null;
  if (only.kind === "question") return text.trim() ? { prompt: only, action: "answer", text: text.trim() } : null;
  const action = parseApprovalReply(text);
  return action ? { prompt: only, action, text: "" } : null;
}

export function takeOperatorAnswer(
  text: string,
  prompts: readonly OperatorPrompt[],
  latest: () => OperatorLatest,
  answered: Set<string>,
): { answer: OperatorAnswer; repeat: boolean } | null {
  const answer = pickOperatorAnswer(text, prompts, latest);
  if (!answer) return null;
  if (answered.has(answer.prompt.key)) return { answer, repeat: true };
  answered.add(answer.prompt.key);
  return { answer, repeat: false };
}

export function scrubPaths(text: string, secretPaths: readonly string[], limit = 300): string {
  return secretPaths
    .filter((path) => path !== "")
    .reduce((result, path) => result.split(path).join("<keys>"), text)
    .slice(0, limit);
}

function longestTicks(value: string): number {
  return Math.max(0, ...Array.from(value.matchAll(/`+/gu), (match) => match[0].length));
}

function messageBlock(value: string): string {
  const fence = "`".repeat(Math.max(3, longestTicks(value) + 1));
  return `${fence}message\n${value}\n${fence}`;
}

function inlineCode(value: string): string {
  const fence = "`".repeat(longestTicks(value) + 1);
  return `${fence} ${value.replace(/\s+/gu, " ")} ${fence}`;
}

function oneLine(value: string): string {
  return value.replace(/\s+/gu, " ").trim().replace(/\.+$/u, "");
}

export function recipientText(send: Pick<OperatorSend, "recipient" | "recipientName">): string {
  return inlineCode(send.recipientName || send.recipient);
}

function sentTo(send: OperatorSend): string {
  return sourceText("status.agent.operatorSentTo", { app: send.app, recipient: recipientText(send) });
}

export function operatorEventText(event: OperatorEvent): string {
  switch (event.kind) {
    case "sent":
      return sourceText("status.agent.operatorSent", {
        app: event.send.app,
        recipient: recipientText(event.send),
      });
    case "question":
      if (event.text === OWNER_DECLINED) return sourceText("status.agent.operatorDeclined", { id: event.goalId });
      return sourceText("status.agent.operatorQuestion", { id: event.goalId, question: messageBlock(event.text) });
    case "approval":
      return sourceText("status.agent.operatorApproval", {
        id: event.goalId,
        account: inlineCode(event.send.account),
        app: inlineCode(event.send.app),
        recipient: recipientText(event.send),
        message: event.send.subject
          ? `${sourceText("status.agent.operatorSubject", { subject: inlineCode(event.send.subject) })}\n\n${messageBlock(event.send.body)}`
          : messageBlock(event.send.body),
      });
    case "finished":
      if (event.answer)
        return sourceText("status.agent.operatorAnswer", { id: event.goalId, answer: messageBlock(event.answer) });
      return sourceText(event.status === "done" ? "status.agent.operatorGoalDone" : "status.agent.operatorGoalClosed", {
        id: event.goalId,
        text: oneLine(event.text),
      });
  }
}

export function operatorApprovalBlock(event: OperatorEvent): ConversationUiBlock | null {
  if (event.kind !== "approval") return null;
  const { send } = event;
  if (send.body.length > UI_BLOCK_LIMITS.preview) return null;
  const title = sourceText("status.agent.operatorCardTitle", {
    app: send.app,
    recipient: send.recipientName || send.recipient,
  });
  return normalizeConversationUiBlock({
    version: UI_BLOCK_VERSION,
    blockId: autopilotRequestBlockId(event.goalId, event.id),
    spec: {
      type: "confirm",
      title: title.slice(0, UI_BLOCK_LIMITS.title),
      ...(send.subject
        ? { fields: [{ label: sourceText("status.agent.operatorCardSubject"), value: send.subject }] }
        : {}),
      preview: send.body,
      actions: [
        { id: AUTOPILOT_SEND_ACTION, label: sourceText("status.agent.operatorCardSend"), style: "primary" },
        { id: AUTOPILOT_CANCEL_ACTION, label: sourceText("status.agent.operatorCardCancel"), style: "ghost" },
      ],
    },
    state: { status: "pending" },
  });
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
