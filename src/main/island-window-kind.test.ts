import { describe, expect, it } from "vitest";
import { islandWindowKind } from "./linux-wayland-output";

describe("the kind of window the island gets", () => {
  it("is a panel on a Mac whether or not the display has a notch", () => {
    // His machine has no notch and the island must still exist: the kind never depends on the display, and it does not
    // depend on whether this instance also serves.
    expect(islandWindowKind("darwin", () => false)).toBe("panel");
    expect(islandWindowKind("darwin", () => true)).toBe("panel");
  });

  it("is a tool window on Windows", () => {
    expect(islandWindowKind("win32", () => false)).toBe("tool");
  });

  it("is an x11 overlay on Linux when overlays work, and nothing when they do not", () => {
    expect(islandWindowKind("linux", () => true)).toBe("x11");
    expect(islandWindowKind("linux", () => false)).toBeNull();
  });
});
