import { agentProviderDescriptor } from "@openbot/contracts/agent-providers";
import {
  CUSTOM_PROVIDER_DEFAULT_INPUTS,
  CUSTOM_PROVIDER_HARNESS_INPUT_KINDS,
  CUSTOM_PROVIDER_HARNESS_ORDER,
  CUSTOM_PROVIDER_HARNESSES,
  customProviderHarnessesFor,
  preferredCustomProviderHarness,
} from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";

describe("custom provider harnesses", () => {
  it("offers all four harnesses on a newer host and only the first two on an older one", () => {
    expect(customProviderHarnessesFor(true)).toEqual(["hermes", "openinstinct", "opencode", "pi"]);
    expect(customProviderHarnessesFor(false)).toEqual(["opencode", "pi"]);
  });

  it("lists the base harnesses first and every harness exactly once", () => {
    expect(CUSTOM_PROVIDER_HARNESS_ORDER.slice(0, 2)).toEqual(["hermes", "openinstinct"]);
    expect([...CUSTOM_PROVIDER_HARNESS_ORDER].sort()).toEqual([...CUSTOM_PROVIDER_HARNESSES].sort());
  });

  it("starts a new provider on Hermes, then Open Instinct, then the first ready harness", () => {
    expect(preferredCustomProviderHarness(["opencode", "pi", "hermes", "openinstinct"])).toBe("hermes");
    expect(preferredCustomProviderHarness(["opencode", "openinstinct"])).toBe("openinstinct");
    expect(preferredCustomProviderHarness(["pi", "opencode"])).toBe("pi");
    expect(preferredCustomProviderHarness([])).toBe("opencode");
  });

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
    expect(agentProviderDescriptor("openinstinct").cliName).toBe("Dani Classic");
    expect(agentProviderDescriptor("openinstinct").displayName).toBe("Dani Classic");
  });
});
