// @vitest-environment node

import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { waitForWarmUp } from "./warm-up-budget";

describe("waiting for the Computer Use warm-up", () => {
  it("carries on, and says so, when the warm-up never finishes", async () => {
    const warn = vi.fn();
    const stuck = Effect.runFork(Effect.never);
    const outcome = await Effect.runPromise(waitForWarmUp(stuck, { budgetMs: 10, warn }));
    expect(outcome).toBe("timed-out");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("returns as soon as the warm-up finishes, without a warning", async () => {
    const warn = vi.fn();
    const quick = Effect.runFork(Effect.succeed("warm"));
    const outcome = await Effect.runPromise(waitForWarmUp(quick, { budgetMs: 5_000, warn }));
    expect(outcome).toBe("ready");
    expect(warn).not.toHaveBeenCalled();
  });
});
