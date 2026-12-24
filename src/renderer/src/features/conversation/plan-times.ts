import type { AgentMessage, AgentMessagePlan } from "@dani-dex/ui/data";
import type { TurnEnd } from "./turn-step-lines";

type PlanStep = AgentMessagePlan["steps"][number];

interface PlanStepTime {
  status: PlanStep["status"];
  startedAt?: number | undefined;
  endedAt?: number | undefined;
}

type PlanTimes = ReadonlyMap<string, PlanStepTime>;

const SETTLE_MS = 5_000;
const records = new Map<string, PlanTimes>();

export function planStepKeys(steps: readonly Pick<PlanStep, "text">[]): string[] {
  const copies = new Map<string, number>();
  return steps.map(({ text }) => {
    const copy = (copies.get(text) ?? 0) + 1;
    copies.set(text, copy);
    return `${copy}:${text}`;
  });
}

function notePlanSteps(
  previous: PlanTimes | undefined,
  steps: readonly Pick<PlanStep, "text" | "status">[],
  { at, sees }: { at: number; sees: boolean },
): PlanTimes {
  const keys = planStepKeys(steps);
  const kept = new Set(keys);
  const runningStepLeft = [...(previous ?? [])].some(([key, { status }]) => status === "inProgress" && !kept.has(key));
  return new Map(
    steps.map(({ status }, index): [string, PlanStepTime] => {
      const key = keys[index] ?? "";
      const last = previous?.get(key);
      if (last?.status === status) return [key, last];
      if (sees && status === "inProgress" && (last || !runningStepLeft)) return [key, { status, startedAt: at }];
      if (sees && status === "completed" && last?.startedAt !== undefined && last.status === "inProgress")
        return [key, { status, startedAt: last.startedAt, endedAt: at }];
      return [key, { status }];
    }),
  );
}

export function createPlanWatch() {
  let watched: ReadonlyMap<string, number> = new Map();
  return (messages: readonly AgentMessage[], at: number): ReadonlyMap<string, PlanTimes> => {
    const times = new Map<string, PlanTimes>();
    const next = new Map<string, number>();
    for (const { id, kind, plan, streaming, createdAt } of messages) {
      if (kind !== "plan" || !plan) continue;
      const previous = records.get(id);
      if (!previous && !streaming) continue;
      const created = Math.abs(at - Date.parse(createdAt ?? "")) < SETTLE_MS;
      const since = watched.get(id) ?? (created ? Number.NEGATIVE_INFINITY : at);
      const noted = notePlanSteps(previous, plan.steps, { at, sees: at - since >= SETTLE_MS });
      next.set(id, since);
      records.set(id, noted);
      times.set(id, noted);
    }
    watched = next;
    return times;
  };
}

export function planRun(
  plan: AgentMessagePlan,
  turn: { streaming: boolean; waiting: boolean; replaced: boolean; end: TurnEnd | undefined },
): "running" | "waiting" | "stopped" | "ended" {
  if (turn.streaming) return turn.waiting ? "waiting" : "running";
  const open = plan.steps.some(({ status }) => status !== "completed");
  return plan.stopped && !turn.replaced && turn.end !== "ended" && open ? "stopped" : "ended";
}

export function planContinue(chat: {
  channel: boolean;
  turnRuns: boolean;
  canSend: boolean;
  sent: boolean;
}): "hidden" | "off" | "on" {
  if (chat.channel || chat.turnRuns) return "hidden";
  return chat.canSend && !chat.sent ? "on" : "off";
}

export function planStepMs(time: PlanStepTime | undefined, now: number): number | undefined {
  if (time?.startedAt === undefined) return undefined;
  if (time.status === "inProgress") return Math.max(0, now - time.startedAt);
  return time.endedAt === undefined ? undefined : time.endedAt - time.startedAt;
}
