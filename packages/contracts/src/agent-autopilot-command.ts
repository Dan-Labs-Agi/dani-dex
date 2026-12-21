export type AutopilotCommand =
  | { kind: "show" }
  | { kind: "clear" }
  | { kind: "reset" }
  | { kind: "stop"; id: number | null }
  | { kind: "add"; text: string };

const AUTOPILOT = /^\s*\/autopilot(?:\s+([\s\S]*))?$/u;
const STOP = /^stop(?:\s+#?(\d+))?$/iu;

export function parseAutopilotCommand(text: string): AutopilotCommand | null {
  const match = AUTOPILOT.exec(text);
  if (!match) return null;
  const rest = (match[1] ?? "").trim();
  if (rest === "") return { kind: "show" };
  if (/^clear$/iu.test(rest)) return { kind: "clear" };
  if (/^reset$/iu.test(rest)) return { kind: "reset" };
  const stop = STOP.exec(rest);
  if (stop) return { kind: "stop", id: stop[1] ? Number(stop[1]) : null };
  return { kind: "add", text: rest };
}
