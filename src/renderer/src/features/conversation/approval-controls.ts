import {
  type AgentAdminSettings,
  type AgentApproval,
  type AgentMode,
  type AgentPermissionLevel,
  agentPermissionLevel,
  agentPermissionUpdate,
  DEFAULT_AGENT_ACCESS,
  type ServerSummary,
} from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import type { ApprovalControls, ApprovalResult } from "@dani-dex/ui/features/conversation/approval-results";
import { currentText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createSignal } from "solid-js";
import type { AnsweredApproval, ApprovalAnswers } from "../../answered-prompts";
import { agentsPort } from "../agents/agents-port";
import { serverCanAdministerAgents } from "../agents/remote-agent-admin";
import type { PromptAnswerOptions } from "./conversation-types";

interface ApprovalControlsSource {
  server: () => ServerSummary | undefined;
  agents: () => readonly AgentProfile[];
  approvals: () => readonly AgentApproval[];
  autoApproves: (agentId: string) => boolean;
  modeOf: (agentId: string) => AgentMode;
  isPayment: (approval: AgentApproval) => boolean;
  answers: ApprovalAnswers;
  respond: (
    agentId: string,
    requestId: string | number,
    decision: "accept",
    options: PromptAnswerOptions,
  ) => Promise<boolean>;
}

export function createApprovalControls(source: ApprovalControlsSource) {
  const [adminSettings, setAdminSettings] = createSignal<Record<string, AgentAdminSettings>>({});
  const adoptSettings = (agentId: string, settings: AgentAdminSettings) =>
    setAdminSettings((current) => ({ ...current, [agentId]: settings }));

  const settingsReads = createMemo(
    () => {
      const server = source.server();
      if (server?.kind !== "remote" || !serverCanAdministerAgents(server)) return null;
      const waiting = source.approvals();
      const allowed = source.answers.list().filter((answer) => answer.outcome === "always");
      return {
        serverId: server.id,
        agentIds: new Set([...waiting, ...allowed].map((item) => item.agentId)),
        key: JSON.stringify([server.id, ...[...waiting, ...allowed].map((item) => [item.agentId, item.requestId])]),
      };
    },
    { equals: (left, right) => left?.key === right?.key },
  );
  createEffect(settingsReads, (reads) => {
    if (!reads) return;
    let live = true;
    for (const agentId of reads.agentIds)
      agentsPort()
        .agent.getAgentAdminSettings(agentId, reads.serverId)
        .then((settings) => {
          if (live) adoptSettings(agentId, settings);
        })
        .catch(() => undefined);
    return () => {
      live = false;
    };
  });

  function levelOf(agentId: string): AgentPermissionLevel | undefined {
    if (source.server()?.kind !== "local") {
      const settings = adminSettings()[agentId];
      return settings && agentPermissionLevel(settings);
    }
    const agent = source.agents().find((candidate) => candidate.id === agentId);
    return agent
      ? agentPermissionLevel({
          access: agent.access ?? DEFAULT_AGENT_ACCESS,
          autoApprove: source.autoApproves(agentId),
        })
      : undefined;
  }

  function modeOf(agentId: string): AgentMode | undefined {
    return source.server()?.kind === "local" ? source.modeOf(agentId) : adminSettings()[agentId]?.mode;
  }

  async function setLevel(server: ServerSummary, agentId: string, level: "ask" | "full"): Promise<void> {
    const input = agentPermissionUpdate(agentId, level);
    const settings = await agentsPort().agent.updateAgentAdminSettings(input, server.id);
    if (server.kind !== "local") adoptSettings(agentId, settings);
  }

  function resultOf(answer: AnsweredApproval): ApprovalResult {
    const { agentId, turnId, at } = answer;
    const agent = source.agents().find((candidate) => candidate.id === agentId);
    const result: ApprovalResult = {
      turnId,
      at,
      agentName: agent?.name ?? currentText().t("chat.message.agentFallback"),
      outcome: answer.outcome,
    };
    const server = source.server();
    const level = answer.outcome === "always" ? levelOf(agentId) : undefined;
    if (!server || level === undefined) return result;
    if (server.kind === "remote" && adminSettings()[agentId]?.autoApproveLocked) return result;
    return level === "full"
      ? { ...result, undo: () => setLevel(server, agentId, "ask") }
      : { ...result, outcome: "asks-again" };
  }

  const controls: ApprovalControls = {
    waiting: (approval) =>
      source
        .approvals()
        .filter((candidate) => candidate.agentId === approval.agentId && candidate.threadId === approval.threadId)
        .length,
    alwaysAllow: (approval) => {
      const server = source.server();
      if (!server || source.isPayment(approval) || levelOf(approval.agentId) !== "ask") return undefined;
      const { agentId, turnId, requestId } = approval;
      if (modeOf(agentId) === "yolo") return undefined;
      return async () => {
        if (!(await source.respond(agentId, requestId, "accept", { silent: true }))) return false;
        let outcome: AnsweredApproval["outcome"] = "allowed";
        try {
          await setLevel(server, agentId, "full");
          outcome = "always";
        } finally {
          source.answers.add({ agentId, turnId, requestId: String(requestId), outcome, at: Date.now() });
        }
        return true;
      };
    },
    results: (agentId) => {
      const turns = new Map<string, ApprovalResult>();
      for (const answer of source.answers.list()) {
        if (answer.agentId !== agentId) continue;
        const shown = turns.get(answer.turnId);
        if (!shown?.undo) turns.set(answer.turnId, resultOf(answer));
      }
      return [...turns.values()];
    },
  };

  return { controls, adoptSettings, settingsOf: (agentId: string) => adminSettings()[agentId] };
}
