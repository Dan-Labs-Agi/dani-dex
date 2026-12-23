import type { CustomProviderHarness } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import {
  endpointIdOfModel,
  friendlyModelId,
  isCustomEndpointModel,
  isFreeHarnessModel,
} from "./provider-model-options";

const ids = new Map<string, CustomProviderHarness>([
  ["openrouter-ds31", "hermes"],
  ["dani-free", "hermes"],
]);

describe("endpoint identity in model ids", () => {
  it("reads the endpoint out of Hermes custom ids and slash ids", () => {
    expect(endpointIdOfModel("custom:openrouter-ds31:anthropic/claude-sonnet-4")).toBe("openrouter-ds31");
    expect(endpointIdOfModel("openrouter-ds31/gpt-5")).toBe("openrouter-ds31");
    expect(endpointIdOfModel("custom:")).toBeNull();
    expect(endpointIdOfModel("gpt-5")).toBeNull();
    expect(endpointIdOfModel(null)).toBeNull();
  });

  it("groups Hermes custom ids under their endpoint even though the runtime reports provider dani", () => {
    expect(isCustomEndpointModel("dani", "custom:openrouter-ds31:x/y", ids)).toBe(true);
    expect(isCustomEndpointModel("dani", "custom:unknown:x/y", ids)).toBe(false);
    expect(isCustomEndpointModel("dani", "plain-model", ids)).toBe(false);
  });
});

describe("isFreeHarnessModel", () => {
  it("keeps free and Dani Auto, drops paid provider models", () => {
    expect(isFreeHarnessModel({ id: "google/gemma-3-27b-it:free", name: "Gemma 3" })).toBe(true);
    expect(isFreeHarnessModel({ id: "dani-auto", name: "Dani Auto" })).toBe(true);
    expect(isFreeHarnessModel({ id: "x/y", name: "Flash Free" })).toBe(true);
    expect(isFreeHarnessModel({ id: "mistralai/mistral-large", name: "Mistral Large" })).toBe(false);
    expect(isFreeHarnessModel({ id: "freedom-1", name: "Freedom" })).toBe(false);
  });
});

describe("friendlyModelId", () => {
  it("never shows the raw custom id", () => {
    expect(friendlyModelId("custom:dani-auto", "Dani Free Auto")).toBe("Dani Free Auto");
    expect(friendlyModelId("custom:openrouter-ds31:google/gemma-4", "Dani Free Auto")).toBe("google/gemma-4");
    expect(friendlyModelId("gpt-5", "Dani Free Auto")).toBe("gpt-5");
  });
});
