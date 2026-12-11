import { describe, expect, it } from "vitest";
import { exitIsIdleRelease } from "./idle-exit";

const base = { ranForMs: 5 * 60_000, stableAfterMs: 2 * 60_000, inUse: false, stopping: false };

describe("exitIsIdleRelease", () => {
  it("treats a stable idle process that exited as a release so the composer stays ready", () => {
    expect(exitIsIdleRelease(base)).toBe(true);
  });
  it("keeps crash handling when it ran briefly, had work in flight, or the app is stopping", () => {
    expect(exitIsIdleRelease({ ...base, ranForMs: 5_000 })).toBe(false);
    expect(exitIsIdleRelease({ ...base, inUse: true })).toBe(false);
    expect(exitIsIdleRelease({ ...base, stopping: true })).toBe(false);
  });
});
