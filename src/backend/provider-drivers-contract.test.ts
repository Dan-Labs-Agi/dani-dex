import { AGENT_PROVIDERS } from "@openbot/contracts/agent-providers";
import { CUSTOM_PROVIDER_HARNESSES } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { BUILT_IN_PROVIDER_DRIVERS, requireProviderDriver } from "./provider-drivers";

describe("provider driver registry", () => {
  it("has exactly one driver for every agent provider", () => {
    const ids = BUILT_IN_PROVIDER_DRIVERS.map((driver) => driver.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...AGENT_PROVIDERS].sort());
  });

  it("returns the registered driver for each provider id", () => {
    for (const provider of AGENT_PROVIDERS) expect(requireProviderDriver(provider).id).toBe(provider);
  });

  it("refuses a provider that has no driver", () => {
    expect(() => Reflect.apply(requireProviderDriver, undefined, ["not-a-provider"])).toThrow("Unknown agent provider");
  });

  it("gives every driver the calls a runtime makes without branching on its id", () => {
    for (const driver of BUILT_IN_PROVIDER_DRIVERS) {
      expect(typeof driver.resolveCli, driver.id).toBe("function");
      expect(typeof driver.createClient, driver.id).toBe("function");
      expect(typeof driver.authState, driver.id).toBe("function");
      expect(typeof driver.validateAccount, driver.id).toBe("function");
      expect(driver.signIn, driver.id).toBeDefined();
    }
  });

  it("reports an auth state for a provider with no saved account", () => {
    for (const driver of BUILT_IN_PROVIDER_DRIVERS) expect(driver.authState(null).kind, driver.id).toBeTypeOf("string");
  });

  it("has a driver for every harness a custom provider can run on", () => {
    for (const harness of CUSTOM_PROVIDER_HARNESSES) expect(requireProviderDriver(harness).id).toBe(harness);
  });
});
