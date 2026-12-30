import { describe, expect, it } from "vitest";
import { customRailKeys, hasStoredEndpoint } from "./provider-model-rails";

/**
 * The app's own model has to be in its own picker. These cases pin that: the two entries are listed even when the
 * store has no record for them, an older id stays hidden, and a listed entry without a record is not usable.
 */
function endpoint(id: string, name = id) {
  return { id, name, baseUrl: "http://127.0.0.1:4191/v1", hasApiKey: false, models: [] };
}

describe("customRailKeys", () => {
  it("lists the app's own two models when the store has no record of them", () => {
    expect(customRailKeys([])).toEqual(["custom:dani-free", "custom:dani-free-cloud"]);
  });

  it("keeps the app's own models first, then the endpoints the person saved", () => {
    expect(customRailKeys([endpoint("sandbase"), endpoint("modal")])).toEqual([
      "custom:dani-free",
      "custom:dani-free-cloud",
      "custom:sandbase",
      "custom:modal",
    ]);
  });

  it("does not list the app's own model twice when the store has it", () => {
    expect(customRailKeys([endpoint("dani-free"), endpoint("dani-free-cloud")])).toEqual([
      "custom:dani-free",
      "custom:dani-free-cloud",
    ]);
  });

  it("hides an entry saved under an older id rather than showing two rows for one model", () => {
    expect(customRailKeys([endpoint("dani-free-local"), endpoint("ollama")])).toEqual([
      "custom:dani-free",
      "custom:dani-free-cloud",
      "custom:ollama",
    ]);
  });
});

describe("hasStoredEndpoint", () => {
  it("is true only for an id the store holds", () => {
    expect(hasStoredEndpoint([endpoint("dani-free")], "dani-free")).toBe(true);
    expect(hasStoredEndpoint([endpoint("dani-free")], "dani-free-cloud")).toBe(false);
    expect(hasStoredEndpoint([], "dani-free")).toBe(false);
  });
});
