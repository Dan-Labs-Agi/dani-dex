import { agentStepActivity } from "@dani-dex/contracts/ipc";
import { countToolSteps } from "@dani-dex/ui/features/conversation/AgentSteps";
import type { WorkflowAgentProgress } from "@dani-dex/ui/features/workflows/workflow-board";
import type { TurnProgress, TurnStepLines } from "../conversation/turn-step-lines";
import { lineStep } from "../conversation/turn-steps";

export function workflowAgentProgress(
  agentId: string,
  progress: TurnProgress | undefined,
  lines: TurnStepLines,
): WorkflowAgentProgress | undefined {
  if (!progress?.detail.trim()) return undefined;
  const turn = lines[progress.turnId]?.lines ?? [];
  const current = turn.at(-1)?.text === progress.detail ? turn.length - 1 : turn.length;
  return {
    agentId,
    detail: progress.detail,
    previous: turn
      .slice(0, current)
      .reverse()
      .find((line) => line.text !== progress.detail)?.text,
    activity: agentStepActivity(progress.activity),
    done: Math.max(0, countToolSteps(turn.map(lineStep)) - (progress.running ? 1 : 0)),
  };
}
