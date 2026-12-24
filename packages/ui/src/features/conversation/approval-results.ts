import type { AgentApproval } from "@dani-dex/contracts/ipc";
import type { AgentMessage } from "@dani-dex/ui/data";

export type ApprovalOutcome = "allowed" | "always" | "asks-again" | "denied";

export interface ApprovalResult {
  turnId: string;
  agentName: string;
  outcome: ApprovalOutcome;
  at: number;
  undo?: (() => Promise<void>) | undefined;
}

export interface ApprovalControls {
  waiting: (approval: AgentApproval) => number;
  alwaysAllow: (approval: AgentApproval) => (() => Promise<boolean>) | undefined;
  results: (agentId: string) => readonly ApprovalResult[];
}

export interface PlacedApprovalResult {
  result: ApprovalResult;
  before: string | null;
}

export function placeApprovalResults(
  rows: readonly Pick<AgentMessage, "id" | "turnId" | "createdAt">[],
  results: readonly ApprovalResult[],
  activeTurnId: string | null | undefined,
): PlacedApprovalResult[] {
  return results.flatMap((result) => {
    const last = rows.findLastIndex((row) => row.turnId === result.turnId);
    if (last === -1 && result.turnId !== activeTurnId) return [];
    const later = rows.findIndex(
      (row) => row.turnId === result.turnId && row.createdAt !== undefined && Date.parse(row.createdAt) > result.at,
    );
    const next = later === -1 ? rows[last === -1 ? rows.length : last + 1] : rows[later];
    return [{ result, before: next?.id ?? null }];
  });
}
