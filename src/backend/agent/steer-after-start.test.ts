import { describe, expect, it } from "vitest";
import { threadToSteerAfterStart } from "./steer-after-start";

const base = {
  explain: true,
  steers: true,
  activeTurnId: null,
  snapshotThreadId: "t1",
  agentThreadId: "t0",
  laneActive: true,
} as const;

describe("threadToSteerAfterStart", () => {
  it("waits for the turn when a follow-up lands before the turn id exists", () => {
    expect(threadToSteerAfterStart(base)).toBe("t1");
  });
  it("falls back to the agent thread when the snapshot has none yet", () => {
    expect(threadToSteerAfterStart({ ...base, snapshotThreadId: null })).toBe("t0");
  });
  it("queues when there is no thread at all, no active lane, queue mode, or no explain", () => {
    expect(threadToSteerAfterStart({ ...base, snapshotThreadId: null, agentThreadId: null })).toBeNull();
    expect(threadToSteerAfterStart({ ...base, laneActive: false })).toBeNull();
    expect(threadToSteerAfterStart({ ...base, steers: false })).toBeNull();
    expect(threadToSteerAfterStart({ ...base, explain: false })).toBeNull();
  });
  it("does not defer once a turn is active", () => {
    expect(threadToSteerAfterStart({ ...base, activeTurnId: "turn" })).toBeNull();
  });
});
