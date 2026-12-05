import { describe, expect, it } from "vitest";
import { agentProviderDescriptor } from "@openbot/contracts/agent-providers";
import {
  CUSTOM_PROVIDER_DEFAULT_INPUTS,
  CUSTOM_PROVIDER_HARNESSES,
  CUSTOM_PROVIDER_HARNESS_INPUT_KINDS,
} from "@openbot/contracts/ipc";

describe("custom provider harnesses", () => {
  it("offers opencode, pi, hermes and openinstinct, in that order", () => {
    expect([...CUSTOM_PROVIDER_HARNESSES]).toEqual(["opencode", "pi", "hermes", "openinstinct"]);
  });

  it("describes every harness as a provider with default inputs", () => {
    for (const harness of CUSTOM_PROVIDER_HARNESSES) {
      expect(agentProviderDescriptor(harness).id).toBe(harness);
      expect(CUSTOM_PROVIDER_DEFAULT_INPUTS[harness]).toBeDefined();
      expect(CUSTOM_PROVIDER_HARNESS_INPUT_KINDS[harness].length).toBeGreaterThan(0);
    }
  });

  it("runs openinstinct on the Pi runtime", () => {
    expect(agentProviderDescriptor("openinstinct").cliName).toBe("Pi CLI");
    expect(agentProviderDescriptor("openinstinct").displayName).toBe("Open Instinct");
  });
});
