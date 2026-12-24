import type { AgentApproval, AgentPromptQuestion, AgentPromptResolution } from "@dani-dex/contracts/ipc";
import type { DynamicRecord } from "@dani-dex/contracts/runtime-values";
import { getRecord, getString } from "../protocol";
import { mcpToolCallConsent } from "./instructions/prompts";

export interface PersonAnswer {
  agentId: string;
  threadId: string;
  turnId: string;
  itemId: string | null;
  callId: string | null;
  question: { id: string; text: string } | null;
}

export function deniedAnswer(
  owner: Pick<AgentApproval, "agentId" | "threadId" | "turnId">,
  params: unknown,
): PersonAnswer {
  return {
    agentId: owner.agentId,
    threadId: owner.threadId,
    turnId: owner.turnId,
    itemId: getString(params, "itemId") ?? getString(params, "toolCallId"),
    callId: getString(params, "callId"),
    question: null,
  };
}

export function promptAnswer(
  pending: {
    responseKind: "dynamic-tool" | "mcp-elicitation" | "user-input" | "ui-block";
    params: unknown;
    agentId: string;
    publicThreadId: string;
    turnId: string;
    messageId: string;
    questions: readonly AgentPromptQuestion[];
  },
  answers: Readonly<Record<string, readonly string[]>>,
  result: unknown,
): PersonAnswer | null {
  const { responseKind, params, questions } = pending;
  if (responseKind !== "mcp-elicitation" && responseKind !== "user-input") return null;
  const owner = { agentId: pending.agentId, threadId: pending.publicThreadId, turnId: pending.turnId };
  const denied = deniedAnswer(owner, params);
  const action = getString(result, "action");
  if (mcpToolCallConsent(params)) return action === "decline" ? denied : null;
  const text = questions[0]?.question;
  const answered = Object.values(answers).some((values) => values.some((value) => value.trim() !== ""));
  if (!text || !answered || action === "decline" || action === "cancel") return null;
  return { ...denied, question: { id: pending.messageId, text } };
}

export function welcomeAnswerText(questions: AgentPromptQuestion[], resolution: AgentPromptResolution): string {
  const [question] = questions;
  if (questions.length !== 1 || !question || question.isSecret || resolution.status !== "answered") return "";
  const response = resolution.responses[question.id];
  return response?.status === "answered" && response.answers ? response.answers.join(", ").trim() : "";
}

type ApprovalReply =
  | { permissions: DynamicRecord; scope: "turn" }
  | { decision: "approved" | { denied: { rejection: string } } }
  | { decision: "accept" | "decline" };

export function approvalReply(
  method: string,
  params: unknown,
  decision: "accept" | "decline",
  rejection: string,
): ApprovalReply {
  if (method === "item/permissions/requestApproval")
    return { permissions: decision === "accept" ? (getRecord(params, "permissions") ?? {}) : {}, scope: "turn" };
  if (method === "applyPatchApproval" || method === "execCommandApproval")
    return { decision: decision === "accept" ? "approved" : { denied: { rejection } } };
  return { decision };
}
