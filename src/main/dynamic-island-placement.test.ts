import { describe, expect, it } from "vitest";
import {
  dynamicIslandFocusedBounds,
  islandTucksAway,
  MAIN_WINDOW_TOP_ROW_HEIGHT,
} from "./dynamic-island-placement";

const island = { x: 653, y: 0, width: 614, height: 380 };

describe("dynamicIslandFocusedBounds", () => {
  it("drops the island below the main window's top row while the window is focused", () => {
    const placed = dynamicIslandFocusedBounds(island, { x: 365, y: 159, width: 1200, height: 820 });
    expect(placed.y).toBe(159 + MAIN_WINDOW_TOP_ROW_HEIGHT);
  });

  it("centers the island on the main window rather than on the display", () => {
    const placed = dynamicIslandFocusedBounds(island, { x: 365, y: 159, width: 1200, height: 820 });
    expect(placed.x).toBe(365 + Math.round((1200 - 614) / 2));
    expect(placed.width).toBe(island.width);
    expect(placed.height).toBe(island.height);
  });

  it("still drops below the top row when the main window fills the display", () => {
    const placed = dynamicIslandFocusedBounds(island, { x: 0, y: 0, width: 1920, height: 1080 });
    expect(placed.y).toBe(MAIN_WINDOW_TOP_ROW_HEIGHT);
    expect(placed.x).toBe(653);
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
