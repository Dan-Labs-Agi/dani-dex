import { describe, expect, it } from "vitest";
import { dynamicIslandDisplayMode, dynamicIslandWindowAllowed } from "./dynamic-island-window";

const macbookWithNotch = { internal: true, bounds: { x: 0, y: 0, width: 1512, height: 982 } };
const macDisplayWithoutNotch = { internal: true, bounds: { x: 0, y: 0, width: 1440, height: 900 } };
const externalDisplay = { internal: false, bounds: { x: 0, y: 0, width: 1512, height: 982 } };

describe("dynamicIslandDisplayMode", () => {
  it("draws the notch island on a Mac display that has a notch", () => {
    expect(dynamicIslandDisplayMode(macbookWithNotch as never, "darwin")).toBe("notch");
  });

  it("never draws the notch island on a Mac display without a notch", () => {
    expect(dynamicIslandDisplayMode(macDisplayWithoutNotch as never, "darwin")).toBe("island");
  });

  it("never draws the notch island on an external display", () => {
    expect(dynamicIslandDisplayMode(externalDisplay as never, "darwin")).toBe("island");
  });

  it("never draws the notch island off macOS", () => {
    expect(dynamicIslandDisplayMode(macbookWithNotch as never, "linux")).toBe("island");
  });
});

describe("dynamicIslandWindowAllowed", () => {
  it("creates no island window on a Mac display without a notch", () => {
    expect(dynamicIslandWindowAllowed(macDisplayWithoutNotch as never, "panel")).toBe(false);
  });

  it("creates the island window on a Mac display with a notch", () => {
    expect(dynamicIslandWindowAllowed(macbookWithNotch as never, "panel")).toBe(true);
  });

  it("creates no island window on an external display", () => {
    expect(dynamicIslandWindowAllowed(externalDisplay as never, "panel")).toBe(false);
  });

  it("still creates the window elsewhere, where there is no notch to measure", () => {
    expect(dynamicIslandWindowAllowed(macDisplayWithoutNotch as never, "x11")).toBe(true);
  });
});
