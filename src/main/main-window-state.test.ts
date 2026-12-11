import { describe, expect, it } from "vitest";
import { clampMinimumSize } from "./main-window-state";

describe("clampMinimumSize", () => {
  it("never asks for a minimum larger than the space the window was given", () => {
    // A short laptop display: the work area is smaller than the configured minimum height.
    expect(clampMinimumSize({ minWidth: 960, minHeight: 640 }, { width: 1366, height: 600 })).toEqual({
      minWidth: 960,
      minHeight: 600,
    });
  });

  it("keeps the configured minimum when the display is big enough", () => {
    expect(clampMinimumSize({ minWidth: 960, minHeight: 640 }, { width: 1920, height: 1040 })).toEqual({
      minWidth: 960,
      minHeight: 640,
    });
  });
});
