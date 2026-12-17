import { describe, expect, it, vi } from "vitest";
import { FIRST_RUN_SAVE_BUDGET_MS, settleWithin } from "./first-run-save-deadline";

describe("first-run setup saves", () => {
  it("reports the value when the save settles", async () => {
    const outcome = await settleWithin(async () => "saved", 1_000);
    expect(outcome).toEqual({ status: "settled", value: "saved" });
  });

  it("reports the failure when the save rejects", async () => {
    const cause = new Error("no provider");
    const outcome = await settleWithin(async () => {
      throw cause;
    }, 1_000);
    expect(outcome).toEqual({ status: "failed", cause });
  });

  it("gives up instead of waiting for ever, so the spinner can clear", async () => {
    vi.useFakeTimers();
    const pending = settleWithin(() => new Promise<string>(() => undefined), 50);
    await vi.advanceTimersByTimeAsync(60);
    await expect(pending).resolves.toEqual({ status: "timed-out" });
    vi.useRealTimers();
  });

  it("keeps a budget long enough for a first provider download", () => {
    expect(FIRST_RUN_SAVE_BUDGET_MS).toBeGreaterThanOrEqual(60_000);
  });
});
