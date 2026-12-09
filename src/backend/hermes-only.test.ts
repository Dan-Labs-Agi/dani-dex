import { isStandaloneBlockedProvider } from "@openbot/contracts/agent-providers";
import { describe, expect, it } from "vitest";

describe("Hermes is the only harness", () => {
  it("blocks every standalone provider and keeps Hermes", () => {
    for (const provider of ["codex", "claude", "opencode", "kilocode", "grok", "cursor", "openrouter", "pi"])
      expect(isStandaloneBlockedProvider(provider as never)).toBe(true);
    for (const provider of ["dani", "hermes", "openinstinct", "acp"])
      expect(isStandaloneBlockedProvider(provider as never)).toBe(false);
  });
});
