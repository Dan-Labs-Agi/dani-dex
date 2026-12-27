import { describe, expect, it } from "vitest";
import { repeatedNoticeTitle } from "./notice-title";

const DANI_FAILURE = "Dani could not finish this turn. If its reply gives a reason, do what it says.";

describe("repeatedNoticeTitle", () => {
  it("drops a title the body already opens with", () => {
    expect(repeatedNoticeTitle("Dani", DANI_FAILURE)).toBe(true);
  });

  it("treats a possessive as the same word", () => {
    expect(repeatedNoticeTitle("Dani", "Dani's model key was rejected, so it could not answer.")).toBe(true);
  });

  it("keeps a title that only looks like the start of a longer word", () => {
    expect(repeatedNoticeTitle("Dani", "Daniel could not finish this turn.")).toBe(false);
  });

  it("keeps a run label the body does not say", () => {
    expect(repeatedNoticeTitle("Claude · sonnet-4", DANI_FAILURE)).toBe(false);
  });

  it("compares without case and past leading whitespace", () => {
    expect(repeatedNoticeTitle("dani", "\n  DANI could not finish this turn.")).toBe(true);
  });

  it("keeps nothing to draw when there is no title", () => {
    expect(repeatedNoticeTitle(undefined, DANI_FAILURE)).toBe(false);
    expect(repeatedNoticeTitle("   ", DANI_FAILURE)).toBe(false);
  });

  it("draws a title that is the whole body", () => {
    expect(repeatedNoticeTitle("Dani", "Dani")).toBe(true);
  });
});
