import { describe, expect, it } from "vitest";
import { endpointBrand, endpointMonogram } from "./endpoint-brand";

describe("endpointBrand", () => {
  it("picks the logo of the company behind the endpoint host", () => {
    expect(endpointBrand({ name: "My router", baseUrl: "https://openrouter.ai/api/v1" })).toBe("openrouter");
    expect(endpointBrand({ name: "Custom DeepSeek", baseUrl: "https://api.deepseek.com/v1" })).toBe("deepseek");
    expect(endpointBrand({ name: "Claude", baseUrl: "https://api.anthropic.com/v1" })).toBe("claude");
    expect(endpointBrand({ name: "Kimi", baseUrl: "https://api.moonshot.ai/v1" })).toBe("kimi");
  });

  it("never takes the logo from the model ids an endpoint serves", () => {
    expect(
      endpointBrand({
        name: "Work proxy",
        baseUrl: "https://llm.internal.example/v1",
        models: [{ id: "deepseek-chat" }],
      }),
    ).toBeNull();
    expect(
      endpointBrand({
        name: "NVIDIA NIM",
        baseUrl: "https://integrate.api.nvidia.com/v1",
        models: [{ id: "deepseek-ai/deepseek-r1" }, { id: "moonshotai/kimi-k2" }],
      }),
    ).toBe("nvidia");
  });

  it("keeps OpenRouter's own logo when it serves other makers' models", () => {
    expect(
      endpointBrand({
        name: "OpenRouter",
        baseUrl: "https://openrouter.ai/api/v1",
        models: [{ id: "deepseek/deepseek-chat" }, { id: "anthropic/claude-sonnet" }],
      }),
    ).toBe("openrouter");
  });

  it("brands NVIDIA NIM from its host and name", () => {
    expect(endpointBrand({ name: "NVIDIA NIM", baseUrl: "https://integrate.api.nvidia.com/v1", models: [] })).toBe(
      "nvidia",
    );
  });

  it("never returns the app's own marks, and returns null for an unknown brand", () => {
    const unknown = endpointBrand({ name: "Acme Inference", baseUrl: "https://llm.acme.example/v1", models: [] });
    expect(unknown).toBeNull();
    for (const endpoint of [
      { name: "Dani Free", baseUrl: "http://127.0.0.1:4187/v1" },
      { name: "x", baseUrl: "not a url" },
    ]) {
      const brand = endpointBrand(endpoint);
      expect(brand === "dani" || brand === "openbot" || brand === "hermes").toBe(false);
    }
  });
});

describe("endpointMonogram", () => {
  it("uses one or two capitals of the endpoint name", () => {
    expect(endpointMonogram("NVIDIA NIM")).toBe("NN");
    expect(endpointMonogram("groq")).toBe("G");
    expect(endpointMonogram("  ")).toBe("?");
  });
});
