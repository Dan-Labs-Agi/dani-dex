import type { AgentProviderId } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { hiddenEndpointModels, type SavedEndpoint } from "./custom-endpoints";

function option(id: string, provider: AgentProviderId = "opencode") {
  return {
    provider,
    id,
    name: id,
    description: "",
    defaultReasoningEffort: "medium" as const,
    supportedReasoningEfforts: ["medium" as const],
  };
}

const none = () => new Set<string>();

function hidden(listed: ReturnType<typeof option>[], saved: [string, SavedEndpoint][]) {
  return [...hiddenEndpointModels(listed, new Map(saved), none)].map((each) => each.id);
}

describe("models an added endpoint lists", () => {
  it("are all shown when the endpoint records no model ids of its own", () => {
    // A local Ollama added from discovery carries no saved model ids. It was found with two models, shown as "Added",
    // and the picker then listed neither of them.
    expect(
      hidden(
        [option("ollama-1/qwen3:8b"), option("ollama-1/llama3.2:3b")],
        [["ollama-1", { harness: "opencode", modelIds: [] }]],
      ),
    ).toEqual([]);
  });

  it("hides only the models outside a chosen set", () => {
    expect(
      hidden(
        [option("ollama-1/qwen3:8b"), option("ollama-1/llama3.2:3b")],
        [["ollama-1", { harness: "opencode", modelIds: ["qwen3:8b"] }]],
      ),
    ).toEqual(["ollama-1/llama3.2:3b"]);
  });
});
