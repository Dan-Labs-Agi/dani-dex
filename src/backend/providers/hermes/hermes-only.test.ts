import {
  type AgentProviderId,
  agentProviderName,
  isHiddenProvider,
  isStandaloneBlockedProvider,
} from "@dani-dex/contracts/agent-providers";
import { describe, expect, it } from "vitest";
import { moveToHermes } from "../../stores/agent-store";

describe("Hermes is the only harness", () => {
  it("blocks every standalone provider and keeps Hermes", () => {
    const blocked: AgentProviderId[] = [
      "opencode",
      "kilocode",
      "grok",
      "cursor",
      "openrouter",
      "pi",
      "hermes",
      "openinstinct",
    ];
    const allowed: AgentProviderId[] = ["dani", "acp", "codex", "claude"];
    for (const provider of blocked) expect(isStandaloneBlockedProvider(provider)).toBe(true);
    for (const provider of allowed) expect(isStandaloneBlockedProvider(provider)).toBe(false);
  });

  it("moves an agent on a standalone harness to Hermes and says where it came from", () => {
    for (const provider of ["opencode", "kilocode"] as const) {
      const agent: Parameters<typeof moveToHermes>[0] = { provider, model: "legacy-model" };
      moveToHermes(agent);
      expect(agent.provider).toBe("dani");
      expect(agent.model).toBe("dani/auto");
      expect(agent.harnessSwitchedFrom).toBeTruthy();
    }
  });

  it("moves an agent on the upstream hermes row silently and hides that row and Open Instinct", () => {
    const agent: Parameters<typeof moveToHermes>[0] = { provider: "hermes", model: "legacy-model" };
    moveToHermes(agent);
    expect(agent.provider).toBe("dani");
    expect(agent.harnessSwitchedFrom).toBeUndefined();
    expect(isHiddenProvider("hermes")).toBe(true);
    expect(isHiddenProvider("openinstinct")).toBe(true);
    expect(isHiddenProvider("dani")).toBe(false);
    expect(agentProviderName("dani")).toBe("Dani");
  });

  it("leaves an agent on a connected Claude or ChatGPT account alone", () => {
    for (const provider of ["codex", "claude"] as const) {
      const agent: Parameters<typeof moveToHermes>[0] = { provider, model: "chosen-model" };
      moveToHermes(agent);
      expect(agent).toEqual({ provider, model: "chosen-model" });
    }
  });

  it("leaves a Hermes agent alone", () => {
    const agent: Parameters<typeof moveToHermes>[0] = { provider: "dani", model: "dani/auto" };
    moveToHermes(agent);
    expect(agent).toEqual({ provider: "dani", model: "dani/auto" });
  });
});
