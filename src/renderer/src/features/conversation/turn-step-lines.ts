import type { AgentEvent, AgentStepActivity, AgentTurnCompletedEvent } from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import { cleanAgentMessageText } from "@dani-dex/team-client/agent-message-text";
import type { ActivityIconKind } from "@dani-dex/ui/activity-icon";

export interface TurnProgress {
  turnId: string;
  detail: string;
  running?: boolean;
  activity?: string;
}

export interface TurnStepLine {
  id: string;
  text: string;
  at: number;
  endedAt?: number | undefined;
  activity?: ActivityIconKind | undefined;
  error?: string | undefined;
}

export type TurnEnd = "done" | "failed" | "stopped" | "ended";

interface TurnStepRecord {
  startedAt?: number | undefined;
  endedAt?: number | undefined;
  end?: TurnEnd | undefined;
  lines: readonly TurnStepLine[];
}

export type TurnStepLines = Readonly<Record<string, TurnStepRecord>>;

type TurnStarted = Pick<Extract<AgentEvent, { type: "turn-started" }>, "type" | "turnId">;
type TurnProgressed = Pick<
  Extract<AgentEvent, { type: "turn-progress" }>,
  "type" | "turnId" | "detail" | "running" | "activity" | "error"
>;
type TurnCompleted = Pick<AgentTurnCompletedEvent, "type" | "turnId" | "status" | "continues" | "requeued">;

const TURN_LIMIT = 200;
const LINE_LIMIT = 200;

type StepWord = Exclude<AgentStepActivity, "reviewing"> | "computer" | "media" | "memory" | "skill" | "app";

const STEP_ICONS: Readonly<Record<StepWord, ActivityIconKind>> = {
  searching: "search",
  browsing: "web",
  reading: "read",
  running: "run",
  editing: "edit",
  delegating: "helper",
  working: "app",
  computer: "app",
  media: "picture",
  memory: "memory",
  skill: "skill",
  app: "app",
};

const ICON_BY_WORD = new Map<string, ActivityIconKind>(Object.entries(STEP_ICONS));

export function activityIcon(word: string | undefined): ActivityIconKind | undefined {
  return word === undefined ? undefined : ICON_BY_WORD.get(word);
}

export function turnProgress(event: TurnProgressed): TurnProgress {
  return {
    turnId: event.turnId,
    detail: cleanAgentMessageText(event.detail),
    ...(event.running ? { running: true } : {}),
    ...(event.activity ? { activity: event.activity } : {}),
  };
}

export function noteTurnEvent(
  turns: TurnStepLines,
  event: TurnStarted | TurnProgressed | TurnCompleted,
  at = Date.now(),
): TurnStepLines {
  const turn = turns[event.turnId] ?? { lines: [] };
  if (event.type === "turn-started") {
    if (turn.startedAt !== undefined && turn.end === undefined) return turns;
    return withTurn(turns, event.turnId, { startedAt: turn.startedAt ?? at, lines: turn.lines });
  }
  if (event.type === "turn-completed") {
    const end = turnEnd(event);
    return withTurn(turns, event.turnId, { ...turn, endedAt: at, end, lines: endLastLine(turn.lines, at) });
  }
  const text = cleanAgentMessageText(event.detail);
  const failed = Boolean(event.error) || text === sourceText("status.agent.toolStepFailed");
  const last = turn.lines.at(-1);
  if (last && last.endedAt === undefined && last.text === text && last.error === event.error) return turns;
  const lines = event.running ? turn.lines : endLastLine(turn.lines, at);
  if (!text.trim() || (event.activity === "reviewing" && !failed)) {
    return lines === turn.lines ? turns : withTurn(turns, event.turnId, { ...turn, lines });
  }
  const line: TurnStepLine = {
    id: `${event.turnId}:${last ? Number(last.id.slice(last.id.lastIndexOf(":") + 1)) + 1 : 0}`,
    text,
    at,
    ...(event.error ? { error: event.error } : {}),
    ...(event.activity ? { activity: activityIcon(event.activity) ?? "app" } : {}),
    ...(failed ? { activity: "failed", endedAt: at } : {}),
  };
  return withTurn(turns, event.turnId, { ...turn, lines: [...lines, line].slice(-LINE_LIMIT) });
}

function turnEnd({ status, continues, requeued }: TurnCompleted): TurnEnd {
  if (continues || requeued) return "ended";
  if (status === "completed") return "done";
  return status === "failed" ? "failed" : "stopped";
}

function endLastLine(lines: readonly TurnStepLine[], at: number): readonly TurnStepLine[] {
  const last = lines.at(-1);
  return last && last.endedAt === undefined ? [...lines.slice(0, -1), { ...last, endedAt: at }] : lines;
}

function withTurn(turns: TurnStepLines, turnId: string, turn: TurnStepRecord): TurnStepLines {
  const next: Record<string, TurnStepRecord> = { ...turns };
  delete next[turnId];
  next[turnId] = turn;
  const ids = Object.keys(next);
  for (const old of ids.slice(0, Math.max(0, ids.length - TURN_LIMIT))) delete next[old];
  return next;
}
