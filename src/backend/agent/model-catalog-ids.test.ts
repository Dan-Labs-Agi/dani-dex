import { isAgentModel } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";

// The ids a provider reports are the provider's to choose. A free route that lists a row the app then
// refuses is a model nobody can pick, and the refusal is only a warning in a log.
describe("isAgentModel", () => {
  it("keeps KiloCode's vendor-namespaced ids", () => {
    for (const id of [
      "kilo/~openai/gpt-astra-latest",
      "kilo/~openai/gpt-luna-latest",
      "kilo/~google/gemini-carbon-latest",
      "kilo/~google/gemini-neon-latest",
      "kilo/~moonshot/kimi-pro-latest",
    ])
      expect(isAgentModel(id), id).toBe(true);
  });

  it("keeps the ids the app builds itself", () => {
    for (const id of ["dani/auto", "custom:dani-free:dani-free", "gpt-6-luna", "claude-haiku-5-5"]) {
      expect(isAgentModel(id), id).toBe(true);
    }
  });

  it("still refuses something that is not a model id", () => {
    for (const id of ["", " has-a-space", "has a space", "quote\"inside", "-leading-dash", "a".repeat(161)]) {
      expect(isAgentModel(id), id).toBe(false);
    }
  });
});
