import { describe, expect, it } from "vitest";
import { freeRouteHeaderInputs, freeRouteSourceOf } from "./FreeRouteSourceSetting";

describe("free route source", () => {
  it("reads the choice from header names", () => {
    expect(freeRouteSourceOf(undefined)).toBe("auto");
    expect(freeRouteSourceOf([])).toBe("auto");
    expect(freeRouteSourceOf(["X-Dani-Free-Source-KiloCode"])).toBe("kilocode");
    expect(freeRouteSourceOf(["x-other", "x-dani-free-source-opencode"])).toBe("opencode");
    expect(freeRouteSourceOf(["x-dani-free-source-nonsense"])).toBe("auto");
  });

  it("writes a header per choice, none for auto", () => {
    expect(freeRouteHeaderInputs("auto")).toEqual([]);
    expect(freeRouteHeaderInputs("opencode")).toEqual([{ name: "x-dani-free-source-opencode", value: "1" }]);
  });
});
