import { describe, expect, it } from "vitest";
import { keepsAgentOnItsEndpoint } from "./custom-endpoint-guard";

describe("keepsAgentOnItsEndpoint", () => {
  const harnesses: Record<string, "hermes" | "opencode" | "pi" | "openinstinct"> = {
    "dani-free": "hermes",
    "local-ollama": "opencode",
  };
  const endpointHarnessOf = (id: string) => harnesses[id] ?? null;

  it("holds a hermes agent on the endpoint its model names, even though the pass calls it dani", () => {
    // Found in the 12:09 switch: the agent sat on custom:dani-free:dani-free-auto with provider hermes, the
    // unlisted pass ran as provider "dani" because providerForAgent relabels hermes, and the agent slid to opencode.
    expect(
      keepsAgentOnItsEndpoint({ provider: "hermes", model: "custom:dani-free:dani-free-auto" }, endpointHarnessOf),
    ).toBe(true);
  });

  it("holds an agent on a non-hermes endpoint too", () => {
    expect(
      keepsAgentOnItsEndpoint({ provider: "opencode", model: "custom:local-ollama:qwen3:8b" }, endpointHarnessOf),
    ).toBe(true);
  });

  it("lets a real harness change move the agent", () => {
    // The endpoint now says opencode, the agent is still on hermes: this is the one case the move must happen.
    expect(
      keepsAgentOnItsEndpoint({ provider: "hermes", model: "custom:local-ollama:qwen3:8b" }, (id) =>
        id === "local-ollama" ? "opencode" : null,
      ),
    ).toBe(false);
  });

  it("says nothing about a removed endpoint or a model that names none", () => {
    expect(keepsAgentOnItsEndpoint({ provider: "hermes", model: "custom:gone/x" }, endpointHarnessOf)).toBe(false);
    expect(keepsAgentOnItsEndpoint({ provider: "opencode", model: "opencode/deepseek" }, endpointHarnessOf)).toBe(
      false,
    );
  });
});
