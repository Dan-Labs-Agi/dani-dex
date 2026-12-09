import { isStandaloneBlockedProvider, STANDALONE_BLOCKED_PROVIDERS } from "@openbot/contracts/agent-providers";
import { describe, expect, it } from "vitest";

describe("Hermes is the only harness", () => {
  it("blocks the standalone CLIs and keeps Dani", () => {
    expect([...STANDALONE_BLOCKED_PROVIDERS]).toEqual(["codex", "claude", "opencode", "kilocode"]);
    for (const provider of STANDALONE_BLOCKED_PROVIDERS) expect(isStandaloneBlockedProvider(provider)).toBe(true);
    expect(isStandaloneBlockedProvider("dani")).toBe(false);
    expect(isStandaloneBlockedProvider("hermes")).toBe(false);
  });
});
