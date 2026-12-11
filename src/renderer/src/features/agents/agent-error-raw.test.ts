import { describe, expect, it } from "vitest";
import { RAW_EXCEPTION } from "./agent-error-text";

describe("RAW_EXCEPTION", () => {
  it("catches raw exception names and stack lines", () => {
    for (const text of [
      "acp.exceptions.RequestError: Internal error",
      "TypeError: x is not a function",
      "Traceback (most recent call last):",
    ])
      expect(RAW_EXCEPTION.test(text)).toBe(true);
  });
  it("leaves plain sentences alone", () => {
    for (const text of [
      "Dani's model key was rejected. Check the key in Providers.",
      "HTTP 401: Invalid API key",
      "The agent could not continue. Try again.",
    ])
      expect(RAW_EXCEPTION.test(text)).toBe(false);
  });
});
