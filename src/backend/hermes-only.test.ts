import { isStandaloneBlockedProvider } from "@openbot/contracts/agent-providers";
import { describe, expect, it } from "vitest";
import { moveToHermes } from "./agent-store";

describe("Hermes is the only harness", () => {
  it("blocks every standalone provider and keeps Hermes", () => {
    for (const provider of ["codex", "claude", "opencode", "kilocode", "grok", "cursor", "openrouter", "pi"])
      expect(isStandaloneBlockedProvider(provider as never)).toBe(true);
    for (const provider of ["dani", "hermes", "openinstinct", "acp"])
      expect(isStandaloneBlockedProvider(provider as never)).toBe(false);
  });

  it("moves an agent on a standalone harness to Hermes and says where it came from", () => {
    for (const provider of ["codex", "claude", "opencode", "kilocode"] as const) {
      const agent: Parameters<typeof moveToHermes>[0] = { provider, model: "legacy-model" };
      moveToHermes(agent);
      expect(agent.provider).toBe("dani");
      expect(agent.model).toBe("dani/auto");
      expect(agent.harnessSwitchedFrom).toBeTruthy();
    }
  });

  it("leaves a Hermes agent alone", () => {
    const agent: Parameters<typeof moveToHermes>[0] = { provider: "dani", model: "dani/auto" };
    moveToHermes(agent);
    expect(agent).toEqual({ provider: "dani", model: "dani/auto" });
  });
});
