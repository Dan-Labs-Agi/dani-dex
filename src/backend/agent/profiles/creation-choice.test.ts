import type { AgentModelOption, AgentProviderStatus } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { creationChoice } from "../providers/model-choice";

const models: AgentModelOption[] = [
  {
    id: "gpt-6-luna",
    name: "Luna",
    provider: "codex",
    description: "",
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: [],
  },
  {
    id: "dani-free/dani-free-auto",
    name: "Dani One",
    provider: "dani",
    description: "",
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: [],
  },
];

function status(provider: AgentProviderStatus["id"], state: AgentProviderStatus["state"]): AgentProviderStatus {
  return { id: provider, state, version: null, message: null, off: false };
}

const context = { developmentDefaults: false, providerAvailable: () => true };

describe("creationChoice", () => {
  it("moves a new agent off the built-in default when that provider cannot run", () => {
    const choice = creationChoice(
      { provider: "codex", model: "gpt-6-luna" },
      models,
      [status("codex", "sign-in-required"), status("dani", "available")],
      { provider: "dani", model: null },
      context,
    );
    expect(choice?.provider).toBe("dani");
    expect(choice?.model.id).toBe("dani-free/dani-free-auto");
  });

  it("keeps the built-in default when its provider can run", () => {
    const choice = creationChoice(
      { provider: "codex", model: "gpt-6-luna" },
      models,
      [status("codex", "available"), status("dani", "available")],
      { provider: "codex", model: null },
      context,
    );
    expect(choice?.provider).toBe("codex");
  });

  it("does not move an agent the person chose themselves", () => {
    const choice = creationChoice(
      { provider: "codex", model: "gpt-6-luna" },
      models,
      [status("codex", "sign-in-required"), status("dani", "available")],
      { provider: "dani", model: null },
      context,
    );
    expect(choice?.provider).toBe("dani");
    const chosen = creationChoice(
      { provider: "dani", model: "dani-free/dani-free-auto" },
      models,
      [status("codex", "sign-in-required"), status("dani", "available")],
      { provider: "dani", model: null },
      context,
    );
    expect(chosen?.provider).toBe("dani");
  });
});
