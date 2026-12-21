import type { ConversationMessageSender } from "@openbot/contracts/ipc";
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

export type AutopilotCommand =
  | { kind: "show" }
  | { kind: "clear" }
  | { kind: "reset" }
  | { kind: "stop"; id: number | null }
  | { kind: "add"; text: string };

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

export interface OperatorPost {
  threadId: string | null;
  agentName: string;
  rowId: string | null;
}

export interface OperatorPrompt {
  key: string;
  kind: "question" | "approval";
  id: number;
  goalId: number;
  rowId: string | null;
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

function fenced(value: string): string {
  const fence = "`".repeat(Math.max(3, longestTicks(value) + 1));
  return `${fence}\n${value}\n${fence}`;
}

export function inlineCode(value: string): string {
  const fence = "`".repeat(longestTicks(value) + 1);
  return `${fence} ${value.replace(/\s+/gu, " ")} ${fence}`;
}

function oneLine(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

function sentTo(send: OperatorSend): string {
  return sourceText("status.agent.operatorSentTo", { app: send.app, recipient: inlineCode(send.recipient) });
}

export function operatorEventText(event: OperatorEvent): string {
  switch (event.kind) {
    case "sent":
      return sourceText("status.agent.operatorSent", {
        app: event.send.app,
        recipient: inlineCode(event.send.recipient),
      });
    case "question":
      return sourceText("status.agent.operatorQuestion", { id: event.goalId, question: fenced(event.text) });
    case "approval":
      return sourceText("status.agent.operatorApproval", {
        id: event.goalId,
        account: inlineCode(event.send.account),
        app: inlineCode(event.send.app),
        recipient: inlineCode(event.send.recipient),
        message: event.send.subject
          ? `${sourceText("status.agent.operatorSubject", { subject: inlineCode(event.send.subject) })}\n\n${fenced(event.send.body)}`
          : fenced(event.send.body),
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
