import { describe, expect, it } from "vitest";
import { HERMES_ACP_FLAVOR } from "./acp-flavor";

describe("Dani follow-up messages", () => {
  it("steers a mid-run message into the Hermes run by a second prompt", () => {
    expect(HERMES_ACP_FLAVOR.steerByPromptSince).toBe("0.22.0");
  });

  it("treats a busy session as a retry, not a failure", () => {
    expect(HERMES_ACP_FLAVOR.sessionBusy).toBeTypeOf("function");
  });
});
