import type { AgentModelOption, AgentSummary } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { backgroundModel } from "./background-model";

const model = (provider: AgentModelOption["provider"], id: string): AgentModelOption => ({
  provider,
  id,
  name: id,
  description: "",
  defaultReasoningEffort: "medium",
  supportedReasoningEfforts: ["medium"],
});

const agent = (provider: AgentSummary["provider"], id: string): AgentSummary =>
  ({ provider, model: id }) as AgentSummary;

describe("backgroundModel", () => {
  it("keeps the agent's own model on Dani, whose models are free by design", () => {
    const models = [model("dani", "dani/auto"), model("dani", "custom:dani-free:dani-free")];
    expect(backgroundModel(agent("dani", "custom:dani-free:dani-free"), models)?.id).toBe(
      "custom:dani-free:dani-free",
    );
  });

  it("moves a review to the provider's default model when that model is cheaper", () => {
    const models = [model("codex", "gpt-6-luna"), model("codex", "gpt-6-astra")];
    expect(backgroundModel(agent("codex", "gpt-6-astra"), models)?.id).toBe("gpt-6-luna");
  });

  it("keeps the agent's own model when it is already the default", () => {
    const models = [model("codex", "gpt-6-luna"), model("codex", "gpt-6-astra")];
    expect(backgroundModel(agent("codex", "gpt-6-luna"), models)?.id).toBe("gpt-6-luna");
  });

  it("keeps a model the price table does not list, because an unknown price is not a cheap one", () => {
    const models = [model("codex", "gpt-6-luna"), model("codex", "gpt-6-unpriced")];
    expect(backgroundModel(agent("codex", "gpt-6-unpriced"), models)?.id).toBe("gpt-6-unpriced");
  });

  it("answers nothing when the agent's own model is not in the list", () => {
    expect(backgroundModel(agent("codex", "gpt-6-astra"), [model("codex", "gpt-6-luna")])).toBeNull();
  });
});
