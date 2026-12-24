import type { AgentTask } from "@dani-dex/contracts/ipc";
import type { RunningJob, WorkRequest } from "@dani-dex/team-client/running-work";
import type { ActivityIconKind } from "@dani-dex/ui/activity-icon";
import type { AgentMessage } from "@dani-dex/ui/data";
import { countToolSteps } from "@dani-dex/ui/features/conversation/AgentSteps";
import type { RunningJobFacts, SidebarChannelWait } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { autopilotRequestOf } from "../conversation/AutopilotRequestCard";
import type { TurnStepLines } from "../conversation/turn-step-lines";
import { lineStep } from "../conversation/turn-steps";

const NEWEST_MESSAGES = 50;

export function pendingAutopilotRequests(
  agentIds: readonly string[],
  messagesOf: (agentId: string) => readonly Parameters<typeof autopilotRequestOf>[0][] | undefined,
): WorkRequest[] {
  return agentIds.flatMap((agentId) =>
    (messagesOf(agentId) ?? []).slice(-NEWEST_MESSAGES).flatMap((message): WorkRequest[] => {
      const card = autopilotRequestOf(message);
      if (card?.block.state.status !== "pending") return [];
      return [
        {
          key: `${agentId}\n${card.block.blockId}`,
          reason: "approval",
          place: { kind: "chat", agentId },
          detail: card.spec.title,
        },
      ];
    }),
  );
}

export function autopilotWaits(requests: readonly WorkRequest[]): Record<string, SidebarChannelWait> {
  return Object.fromEntries(
    requests.flatMap(({ place, reason, detail }) =>
      place.agentId === null ? [] : [[place.agentId, { kind: "waiting" as const, reason, detail }]],
    ),
  );
}

export function runningJobFacts(
  job: RunningJob,
  held: {
    activity: ActivityIconKind | undefined;
    lines: TurnStepLines;
    messages: readonly AgentMessage[] | undefined;
    task: AgentTask | undefined;
  },
): RunningJobFacts {
  if (job.source === "background") return { activity: "run", startedAt: job.since ?? undefined };
  if (job.source === "helpers") return { activity: "helper" };
  if (job.source !== "turn") return { activity: "think", progress: held.task?.progress ?? undefined };
  const turn = job.turnId === null ? undefined : held.lines[job.turnId];
  const plan = held.messages?.findLast((message) => message.kind === "plan" && message.turnId === job.turnId)?.plan;
  return {
    activity: held.activity ?? "think",
    steps: countToolSteps((turn?.lines ?? []).map(lineStep)),
    startedAt: turn?.startedAt,
    plan: plan && {
      done: plan.steps.filter((step) => step.status === "completed").length,
      total: plan.steps.length,
    },
  };
}
