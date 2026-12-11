import type { AgentModelOption } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { startingModel } from "./model-choice";

const model = (id: string, name: string): AgentModelOption =>
  ({
    provider: "dani",
    id,
    name,
    description: "",
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: [],
  }) as AgentModelOption;

describe("startingModel on the Dani harness", () => {
  it("starts on a free model, not the first of the provider dump", () => {
    const models = [model("mistralai/mistral-large", "Mistral Large"), model("google/gemma-4:free", "Gemma")];
    expect(startingModel("dani", models, { provider: "dani", model: null })?.id).toBe("google/gemma-4:free");
  });

  it("prefers Dani Auto when it is listed", () => {
    const models = [model("google/gemma-4:free", "Gemma"), model("dani/auto", "Dani Auto")];
    expect(startingModel("dani", models, { provider: "dani", model: null })?.id).toBe("dani/auto");
  });
});
