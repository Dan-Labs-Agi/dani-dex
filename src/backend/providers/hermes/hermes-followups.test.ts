import { describe, expect, it } from "vitest";
import { HERMES_ACP_FLAVOR } from "../acp/acp-flavor";

describe("Dani follow-up messages", () => {
  it("steers a mid-run message into the Hermes run by a second prompt", () => {
    expect(HERMES_ACP_FLAVOR.steerByPromptSince).toBe("0.22.0");
  });

  it("treats a busy session as a retry, not a failure", () => {
    expect(HERMES_ACP_FLAVOR.sessionBusy).toBeTypeOf("function");
  });
});

describe("Dani follow-up gate", () => {
  it("lets queue controls try to steer on dani and hermes", async () => {
    const { agentSteersTurns } = await import("@dani-dex/contracts/agent-providers");
    for (const provider of ["dani", "hermes"] as const)
      expect(agentSteersTurns({ provider, model: "custom:dani-auto" }, [])).toBe(true);
  });
});

describe("Dani steer timing", () => {
  it("lets a steer go out before the turn's first update", () => {
    expect(HERMES_ACP_FLAVOR.steersBeforeAnswer).toBe(true);
  });
});

describe("Dani hung upstream", () => {
  it("ends a silent Hermes turn after two minutes so the queue drains", () => {
    expect(HERMES_ACP_FLAVOR.turnStallMs).toBe(120_000);
  });
});
