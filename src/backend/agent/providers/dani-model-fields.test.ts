import { describe, expect, it } from "vitest";
import { daniModelFields } from "../../providers/provider-drivers";

describe("the Dani entry in the picker", () => {
  it("no longer offers Model 2 to a new agent", () => {
    // He asked for it not to be shown. The id still routes, so an agent already on it is not moved.
    expect(daniModelFields({ model: "dani-auto-cloud" })).toEqual({ listing: "kept" });
  });

  it("still offers Model 1 as an ordinary choice", () => {
    expect(daniModelFields({ model: "dani-free-auto" })).toEqual({});
  });
});
