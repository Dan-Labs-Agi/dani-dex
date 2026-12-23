import { type DynamicRecord, isDynamicRecord } from "@dani-dex/contracts/runtime-values";

export type CodexToolApprovals = Array<[string, DynamicRecord]>;

export function decodeToolApprovals(value: unknown): CodexToolApprovals | null {
  if (!Array.isArray(value)) return null;
  const approvals: CodexToolApprovals = [];
  for (const entry of value) {
    if (!Array.isArray(entry) || typeof entry[0] !== "string" || !isDynamicRecord(entry[1])) return null;
    approvals.push([entry[0], entry[1]]);
  }
  return approvals;
}

export function approvalRevoked(session: CodexToolApprovals, current: CodexToolApprovals): boolean {
  const before = new Map(session);
  const now = new Map(current);
  const changed = session.some(([key, tools]) =>
    Object.entries(tools).some(([tool, setting]) => JSON.stringify(now.get(key)?.[tool]) !== JSON.stringify(setting)),
  );
  return (
    changed ||
    current.some(([key, tools]) =>
      Object.entries(tools).some(
        ([tool, setting]) =>
          before.get(key)?.[tool] === undefined && !(isDynamicRecord(setting) && setting.approval_mode === "approve"),
      ),
    )
  );
}
