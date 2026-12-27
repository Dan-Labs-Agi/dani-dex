import { describe, expect, it } from "vitest";
import { unappliedSteer } from "./unapplied-steer";

const turnChanged = "This message was aimed at a turn that has already ended.";

describe("unappliedSteer", () => {
  it("keeps the message in the queue while its turn is still running", () => {
    expect(unappliedSteer({ turnStillActive: true, cause: turnChanged, turnChangedText: turnChanged })).toBe("queue");
  });
  it("re-queues the message when the provider refused it because the turn had ended", () => {
    expect(unappliedSteer({ turnStillActive: false, cause: turnChanged, turnChangedText: turnChanged })).toBe(
      "requeue",
    );
  });
  it("leaves an ambiguous failure alone rather than risking a second copy", () => {
    expect(unappliedSteer({ turnStillActive: false, cause: "socket hang up", turnChangedText: turnChanged })).toBe(
      "drop",
    );
  });
});
