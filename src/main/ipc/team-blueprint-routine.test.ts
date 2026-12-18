// @vitest-environment node

import { describe, expect, it } from "vitest";
import { routineForMember } from "./team-blueprint-routine";

const base = { agentId: "agent-1", name: "Growth", task: "Post one distribution action.", timezone: "Asia/Kolkata" };

describe("routineForMember", () => {
  it("runs the task line alone on a daily cadence and catches a missed run up once", () => {
    expect(routineForMember({ ...base, cadence: "daily", at: "09:30" })).toEqual({
      agentId: "agent-1",
      name: "Growth routine",
      instruction: "Post one distribution action.",
      active: true,
      timezone: "Asia/Kolkata",
      schedule: { kind: "daily", time: "09:30" },
      missedPolicy: "run-once",
    });
  });

  it("keeps the weekday for a weekly cadence", () => {
    const routine = routineForMember({ ...base, cadence: "weekly", at: "16:00", weekday: 1 });
    expect(routine.schedule).toEqual({ kind: "weekly", weekday: 1, time: "16:00" });
    expect(routine.missedPolicy).toBe("run-once");
  });

  it("runs hourly on the hour and skips a missed window instead of catching up", () => {
    const routine = routineForMember({ ...base, cadence: "hourly" });
    expect(routine.schedule).toEqual({ kind: "hourly", minute: 0 });
    expect(routine.missedPolicy).toBe("skip");
  });

  it("passes weekdays through with its time", () => {
    const routine = routineForMember({ ...base, cadence: "weekdays", at: "10:00" });
    expect(routine.schedule).toEqual({ kind: "weekdays", time: "10:00" });
  });
});
