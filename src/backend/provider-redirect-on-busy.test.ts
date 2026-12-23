import { agentSteersTurns, providerRedirectsWhenBusy, providerSteersTurns } from "@dani-dex/contracts/agent-providers";
import { describe, expect, it } from "vitest";

describe("redirect when busy", () => {
  it("redirects the Hermes-based providers when their model cannot steer", () => {
    for (const provider of ["dani", "hermes"] as const) {
      expect(providerRedirectsWhenBusy(provider)).toBe(true);
    }
  });

  it("leaves providers that steer natively alone", () => {
    expect(providerSteersTurns("codex")).toBe(true);
    expect(providerRedirectsWhenBusy("codex")).toBe(false);
  });

  it("does not redirect a provider that reports its own steering", () => {
    expect(providerSteersTurns("acp")).toBe(false);
    expect(providerRedirectsWhenBusy("acp")).toBe(false);
    expect(agentSteersTurns({ provider: "acp", model: "" }, [])).toBe(false);
  });
});
