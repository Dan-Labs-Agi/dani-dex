import { describe, expect, it } from "vitest";
import { plainDaniFailure, plainProviderReason } from "./dani-failure-text";

const r401 =
  "custom rejected your API key, so the model can't be reached. Update it in Settings → Providers, or run `hermes setup` in a terminal.\n\nProvider said: HTTP 401: Invalid API key";
const r422 =
  "custom rejected this request as malformed, so the model didn't answer. Start a clean session with /new or switch models with /model; if it keeps happening, run `hermes doctor`.\n\nProvider said: HTTP 422: The model you picked is no longer available. It was removed from the free roster; pick another model.";

describe("plainDaniFailure", () => {
  it("rewrites a 401 without the route name or the upstream commands", () => {
    const out = plainDaniFailure(r401);
    expect(out).toContain("Dani's model key was rejected");
    expect(out).toContain("Invalid API key");
    expect(out).not.toContain("401");
    expect(out).not.toContain("custom");
    expect(out).not.toContain("hermes");
  });
  it("rewrites a 422 and keeps the provider's reason", () => {
    const out = plainDaniFailure(r422);
    expect(out).toContain("choose another model");
    expect(out).toContain("The model you picked is no longer available.");
    expect(out).not.toContain("422");
    expect(out).not.toContain("/new");
    expect(out).not.toContain("hermes");
  });
  it("takes route and model ids out of the reason", () => {
    expect(plainProviderReason("HTTP 500: custom:dani-free-cloud:dani-free-auto failed")).toBe("the model failed");
    expect(plainProviderReason("dani-free-cloud is down")).toBe("Dani is down");
  });
  it("leaves any other text alone", () => {
    expect(plainDaniFailure("Here is your answer.")).toBe("Here is your answer.");
  });
  it("covers rate limits and server errors", () => {
    expect(plainDaniFailure("x\n\nProvider said: HTTP 429: slow down")).toBe(
      "Dani is busy right now. Wait a moment and send your message again.",
    );
    expect(plainDaniFailure("x\n\nProvider said: HTTP 503: down")).toBe(
      "Dani's model is not responding. Try again in a moment.",
    );
  });
});
