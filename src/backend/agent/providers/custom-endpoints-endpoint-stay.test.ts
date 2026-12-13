import { describe, expect, it } from "vitest";
import { movesOutsideEndpoint } from "./custom-endpoints";

describe("movesOutsideEndpoint", () => {
  it("keeps an endpoint agent on its endpoint", () => {
    expect(movesOutsideEndpoint("dani-free-cloud", "dani-free-cloud/dani-auto-cloud")).toBe(false);
  });
  it("refuses a move to another provider when the endpoint has no replacement", () => {
    expect(movesOutsideEndpoint("dani-free-cloud", null)).toBe(true);
  });
  it("refuses a move to a model on a different endpoint or provider", () => {
    expect(movesOutsideEndpoint("dani-free-cloud", "dani-free/dani-free-auto")).toBe(true);
    expect(movesOutsideEndpoint("dani-free-cloud", "nous:openai/gpt-6.2-astra")).toBe(true);
  });
  it("says nothing about agents that are not on an endpoint", () => {
    expect(movesOutsideEndpoint(null, "nous:openai/gpt-6.2-astra")).toBe(false);
  });
});
