import { describe, expect, it } from "vitest";
import { isAgentModel } from "./ipc-agent-identity";

describe("isAgentModel", () => {
  it("keeps the alias ids the free route's proxy lists", () => {
    for (const id of [
      "openrouter/~google/gemini-helium-latest",
      "openrouter/~z-ai/glm-latest",
      "kilo/~openai/gpt-sol-latest",
      "kilo/~anthropic/claude-haiku-latest",
    ]) {
      expect(isAgentModel(id)).toBe(true);
    }
  });

  it("still refuses a leading ~, so an alias is not listed beside its model", () => {
    expect(isAgentModel("~anthropic/claude-sonnet-latest")).toBe(false);
  });

  it("keeps the forms the other providers already used", () => {
    for (const id of [
      "anthropic/claude-opus-5.5",
      "gpt-5.6-codex[high]",
      "opencode/big-pickle",
      "dani/auto",
      "mercury-3",
    ]) {
      expect(isAgentModel(id)).toBe(true);
    }
  });

  it("refuses what it refused before", () => {
    for (const id of ["", " gemini", "-gemini", "gemini 2", "model$name", "a".repeat(161)]) {
      expect(isAgentModel(id)).toBe(false);
    }
  });
});
