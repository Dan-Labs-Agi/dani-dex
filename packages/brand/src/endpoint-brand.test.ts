import { describe, expect, it } from "vitest";
import { endpointBrand, endpointMonogram } from "./endpoint-brand";

describe("endpointBrand", () => {
  it("picks the logo of the company behind the endpoint host", () => {
    expect(endpointBrand({ name: "My router", baseUrl: "https://openrouter.ai/api/v1" })).toBe("openrouter");
    expect(endpointBrand({ name: "Custom DeepSeek", baseUrl: "https://api.deepseek.com/v1" })).toBe("deepseek");
    expect(endpointBrand({ name: "Claude", baseUrl: "https://api.anthropic.com/v1" })).toBe("claude");
    expect(endpointBrand({ name: "Kimi", baseUrl: "https://api.moonshot.ai/v1" })).toBe("kimi");
  });

  it("falls back to the model ids when host and name say nothing", () => {
    expect(
      endpointBrand({ name: "Work proxy", baseUrl: "https://llm.internal.example/v1", models: [{ id: "deepseek-chat" }] }),
    ).toBe("deepseek");
  });

  it("never returns the app's own marks, and returns null for an unknown brand such as NIM", () => {
    const nim = endpointBrand({ name: "NVIDIA NIM", baseUrl: "https://integrate.api.nvidia.com/v1", models: [] });
    expect(nim).toBeNull();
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
