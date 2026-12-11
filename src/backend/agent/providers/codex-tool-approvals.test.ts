import { describe, expect, it } from "vitest";
import { approvalRevoked, type CodexToolApprovals, decodeToolApprovals } from "./codex-tool-approvals";

describe("Codex tool approvals", () => {
  it("decodes stored approval entries and rejects malformed entries", () => {
    const approvals: CodexToolApprovals = [["search", { find: { approval_mode: "approve" } }]];
    expect(decodeToolApprovals(approvals)).toEqual(approvals);
    expect(decodeToolApprovals([["search", null]])).toBeNull();
  });

  it("requires a fresh session for removed or changed approvals, but not for new approved tools", () => {
    const find = { approval_mode: "approve" };
    const session: CodexToolApprovals = [["search", { find }]];
    expect(approvalRevoked(session, [["search", { find, read: { approval_mode: "approve" } }]])).toBe(false);
    expect(approvalRevoked(session, [["search", { find: { approval_mode: "prompt" } }]])).toBe(true);
    expect(approvalRevoked(session, [])).toBe(true);
  });
});
