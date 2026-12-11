import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";

/** A standing goal the person set with /goal. It stays until they clear it. */
export interface AgentGoal {
  text: string;
  setAt: string;
}

export type GoalCommand = { kind: "set"; text: string } | { kind: "show" } | { kind: "clear" };

/** Kept in the agent's own workspace, next to its other files, so the person can read it. */
const GOAL_PATH = join(".dani", "goal.json");

/** /goal on its own asks to see the goal; /goal <text> sets one; /goal clear stops it. */
const GOAL_COMMAND = /^\s*\/goal(?:\s+([\s\S]*))?$/u;

const CLEAR_WORDS = /^(?:clear|stop|done|off|cancel)$/iu;

export function goalFilePath(workspacePath: string): string {
  return join(workspacePath, GOAL_PATH);
}

export function parseGoalCommand(text: string): GoalCommand | null {
  const match = GOAL_COMMAND.exec(text);
  if (!match) return null;
  const rest = (match[1] ?? "").trim();
  if (rest === "") return { kind: "show" };
  if (CLEAR_WORDS.test(rest)) return { kind: "clear" };
  return { kind: "set", text: rest };
}

export async function readAgentGoal(workspacePath: string): Promise<AgentGoal | null> {
  try {
    const parsed = JSON.parse(await readFile(goalFilePath(workspacePath), "utf8"));
    if (!isDynamicRecord(parsed)) return null;
    const { text, setAt } = parsed;
    if (typeof text !== "string" || text.trim() === "" || typeof setAt !== "string") return null;
    if (Number.isNaN(Date.parse(setAt))) return null;
    return { text, setAt };
  } catch {
    return null;
  }
}

export async function writeAgentGoal(workspacePath: string, text: string, now: Date): Promise<AgentGoal> {
  const goal: AgentGoal = { text: text.trim(), setAt: now.toISOString() };
  const path = goalFilePath(workspacePath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(goal, null, 2)}\n`, "utf8");
  return goal;
}

export async function clearAgentGoal(workspacePath: string): Promise<boolean> {
  try {
    await rm(goalFilePath(workspacePath));
    return true;
  } catch {
    return false;
  }
}

/** How long the goal has been standing, as a person reads it: "2 h 15 m", "45 m", "3 d 4 h". */
export function goalAge(setAt: string, now: Date): string {
  const started = Date.parse(setAt);
  if (Number.isNaN(started)) return "an unknown time";
  const minutes = Math.max(0, Math.floor((now.getTime() - started) / 60_000));
  if (minutes < 1) return "under a minute";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return rest > 0 ? `${hours} h ${rest} m` : `${hours} h`;
  return `${rest} m`;
}

export interface GoalBlockOptions {
  /** False when the active route cannot carry tool schemas, so the agent may only reason and report. */
  carriesTools: boolean;
  now: Date;
  /** True for "/goal" on its own: the person asked to see the goal rather than to continue it. */
  showing?: boolean;
}

const NO_TOOLS_RULE =
  "This route carries no tools, so you may only reason about this goal, report progress, and say plainly what you could not do. Never state or imply that you did any of it.";

const PROGRESS_RULE =
  "It is the objective of this turn and of every later turn. Work on it, and report progress on it in each answer, until it is done or the person clears it. Say plainly when it is done or blocked.";

export function goalLine(goal: AgentGoal, now: Date): string {
  return `Goal: ${goal.text} (standing ${goalAge(goal.setAt, now)})`;
}

export function goalPromptBlock(goal: AgentGoal, options: GoalBlockOptions): string {
  return [
    "<openbot_goal>",
    `The person's standing goal, set ${goalAge(goal.setAt, options.now)} ago and still open: ${goal.text}`,
    options.showing
      ? `They asked to see it. Answer with this line first, word for word: ${goalLine(goal, options.now)}`
      : PROGRESS_RULE,
    options.carriesTools ? "" : NO_TOOLS_RULE,
    "</openbot_goal>",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/** The note a "/goal clear" turn carries, so the agent confirms the clear instead of continuing. */
export function clearedGoalNote(): string {
  return [
    "<openbot_goal>",
    "The person cleared their standing goal, so there is no goal to work on now.",
    "Answer in one short line that the goal is cleared. Do not continue the work it described.",
    "</openbot_goal>",
  ].join("\n");
}

/** What the app shows when the person asks to see the goal, without spending a model turn on it. */
export function goalAnswerText(goal: AgentGoal | null, now: Date): string {
  return goal ? goalLine(goal, now) : "No goal is set. Set one with /goal <what you want done>.";
}

/** What the app shows when the person clears the goal. */
export function clearedGoalAnswerText(had: boolean) {
  return had ? "Goal cleared." : "No goal was set.";
}
