export type GoalCommand = { kind: "set"; text: string } | { kind: "show" } | { kind: "clear" };

const GOAL_COMMAND = /^\s*\/goal(?:\s+([\s\S]*))?$/u;
const CLEAR_WORDS = /^(?:clear|stop|done|off|cancel)$/iu;

export function parseGoalCommand(text: string): GoalCommand | null {
  const match = GOAL_COMMAND.exec(text);
  if (!match) return null;
  const rest = (match[1] ?? "").trim();
  if (rest === "") return { kind: "show" };
  if (CLEAR_WORDS.test(rest)) return { kind: "clear" };
  return { kind: "set", text: rest };
}

export function isModelFreeGoalCommand(text: string): boolean {
  const command = parseGoalCommand(text);
  return command?.kind === "show" || command?.kind === "clear";
}
