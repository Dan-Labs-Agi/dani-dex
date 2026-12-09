import { agentSteersTurns, providerRedirectsWhenBusy, providerSteersTurns } from "@openbot/contracts/agent-providers";
import { describe, expect, it } from "vitest";

describe("redirect when busy", () => {
  it("redirects Dani and Hermes, which cannot steer a running turn", () => {
    for (const provider of ["dani", "hermes"] as const) {
      expect(providerSteersTurns(provider)).toBe(false);
      expect(agentSteersTurns({ provider, model: "" }, [])).toBe(false);
      expect(providerRedirectsWhenBusy(provider)).toBe(true);
    }
  });

  it("leaves providers that steer natively alone", () => {
    expect(providerSteersTurns("codex")).toBe(true);
    expect(providerRedirectsWhenBusy("codex")).toBe(false);
  });
});
