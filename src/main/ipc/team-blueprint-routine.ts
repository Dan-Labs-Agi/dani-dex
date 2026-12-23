import type { CreateRoutineInput } from "@dani-dex/contracts/ipc";
import type { TeamBlueprintScheduleCadence } from "@dani-dex/contracts/team-blueprint";

/**
 * The routine a crew member gets on install: its task line alone as the instruction, its cadence as the schedule.
 * A missed daily, weekday or weekly run catches up once; a missed hourly one is skipped, because a late hourly run
 * has no value and must never stack.
 */
export function routineForMember(input: {
  agentId: string;
  name: string;
  task: string;
  cadence: TeamBlueprintScheduleCadence;
  timezone: string;
  at?: string;
  weekday?: number;
}): CreateRoutineInput {
  const time = input.at ?? "09:00";
  return {
    agentId: input.agentId,
    name: `${input.name} routine`,
    instruction: input.task,
    active: true,
    timezone: input.timezone,
    schedule:
      input.cadence === "hourly"
        ? { kind: "hourly", minute: 0 }
        : input.cadence === "weekly"
          ? { kind: "weekly", weekday: input.weekday ?? 1, time }
          : { kind: input.cadence, time },
    missedPolicy: input.cadence === "hourly" ? "skip" : "run-once",
  };
}
