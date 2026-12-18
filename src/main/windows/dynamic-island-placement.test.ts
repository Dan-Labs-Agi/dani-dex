import { describe, expect, it } from "vitest";
import { dynamicIslandFocusedBounds, islandTucksAway } from "./dynamic-island-placement";

const island = { x: 653, y: 0, width: 614, height: 380 };

describe("dynamicIslandFocusedBounds", () => {
  it("keeps the island at the display top while the main window is focused", () => {
    const placed = dynamicIslandFocusedBounds(island, { x: 365, y: 159, width: 1200, height: 820 });
    expect(placed).toEqual(island);
  });

  it("does not move the island when the main window fills the display", () => {
    const placed = dynamicIslandFocusedBounds(island, { x: 0, y: 0, width: 1920, height: 1080 });
    expect(placed).toEqual(island);
  });

  it("never lifts the island above the display top", () => {
    const placed = dynamicIslandFocusedBounds(island, { x: 0, y: -600, width: 1920, height: 1080 });
    expect(placed).toEqual(island);
  });
});

describe("islandTucksAway", () => {
  it("tucks while another app holds focus", () => {
    expect(islandTucksAway({ focused: false })).toBe(true);
  });

  it("stays a full pill while Dani has focus", () => {
    expect(islandTucksAway({ focused: true })).toBe(false);
  });

  it("does not tuck before there is a main window", () => {
    expect(islandTucksAway(null)).toBe(false);
  });
});
