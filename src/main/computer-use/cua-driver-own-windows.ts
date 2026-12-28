import { type DynamicRecord, isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { Point } from "electron";
import type { ToolAction } from "./cua-driver-tool-actions";

export interface OwnWindows {
  pid: number;
  ids: () => ReadonlySet<number>;
  clickThroughIds: () => ReadonlySet<number>;
  names: () => readonly string[];
  focused: () => boolean;
}

export const OWN_WINDOW_REFUSAL =
  "Dani Dex refused this action, because it aims at a window of Dani Dex itself. An agent cannot click, type or scroll in Dani Dex. Do not try another route. Continue in the window of the app that the task needs, or ask the user to do this step in Dani Dex.";

export const UNKNOWN_POINT_REFUSAL =
  "Dani Dex refused this action, because it could not see which window is at that point. Read the windows again, then send the action with the pid and the window_id of the window.";

const READ_TOOLS = [
  "list_apps",
  "list_windows",
  "get_window_state",
  "get_browser_state",
  "verify_state",
  "zoom",
  "parse_visual_regions",
  "move_cursor",
];
const READS: ReadonlySet<string> = new Set(READ_TOOLS);
const KEY_TOOLS: ReadonlySet<string> = new Set(["type_text", "press_key", "hotkey"]);
const POINT_KEYS = [
  ["x", "y"],
  ["from_x", "from_y"],
  ["to_x", "to_y"],
] as const;

const POLICY_REFUSAL = /Permission denied: managed policy: tool '\w+' is not allowed by the Rego policy/gu;

export function ownWindowPolicy(pid: number): string {
  return `package cua.policy
import rego.v1

default allow := false

allow if not aims_at_host

reads := {${READ_TOOLS.map((tool) => JSON.stringify(tool)).join(", ")}}

aims_at_host if {
  not reads[input.tool]
  walk(input, [path, value])
  path[count(path) - 1] == "pid"
  value == ${pid}
}
`;
}

export function withOwnWindowRefusal(line: Buffer): Buffer {
  if (!line.includes("is not allowed by the Rego policy")) return line;
  return Buffer.from(line.toString("utf8").replace(POLICY_REFUSAL, OWN_WINDOW_REFUSAL), "utf8");
}

export function refusalLine(message: string): Buffer {
  const code = message === OWN_WINDOW_REFUSAL ? "own_window" : "unknown_point";
  return Buffer.from(
    `${JSON.stringify({
      ok: true,
      result: {
        content: [{ type: "text", text: message }],
        isError: true,
        structuredContent: { status: "refused", code, message, refusal: { code, message } },
      },
    })}\n`,
    "utf8",
  );
}

export function snapshotIdOf(args: DynamicRecord): string | null {
  if (typeof args.element_token === "string") return args.element_token.split(":")[0] ?? null;
  return typeof args.snapshot_id === "string" ? args.snapshot_id : null;
}

export function aimsAtOwnWindow(
  actions: readonly ToolAction[],
  own: OwnWindows,
  ownSnapshots: ReadonlySet<string>,
): boolean {
  const ids = own.ids();
  return actions.some(({ tool, args }) => {
    if (READS.has(tool)) return false;
    const target: DynamicRecord = isDynamicRecord(args.target) ? args.target : {};
    if ([args.pid, target.pid].some((pid) => Number(pid) === own.pid)) return true;
    if ([args.window_id, target.window_id].some((id) => ids.has(Number(id)))) return true;
    const snapshot = snapshotIdOf(args);
    if (snapshot !== null) return ownSnapshots.has(snapshot);
    if (!namesWindow(args)) return (KEY_TOOLS.has(tool) || typeof args.role === "string") && own.focused();
    return mayNameOwnWindow(args, own);
  });
}

export function desktopPoints(
  actions: readonly ToolAction[],
  screenPerPixel: (args: DynamicRecord) => number | null,
): (Point | null)[] {
  return actions.flatMap(({ tool, args }) => {
    if (READS.has(tool) || snapshotIdOf(args) !== null || namesWindow(args)) return [];
    const factor = screenPerPixel(args);
    return POINT_KEYS.flatMap(([xKey, yKey]) => {
      const { [xKey]: x, [yKey]: y } = args;
      if (typeof x !== "number" || typeof y !== "number") return [];
      return [factor === null ? null : { x: x * factor, y: y * factor }];
    });
  });
}

function mayNameOwnWindow(args: DynamicRecord, own: OwnWindows): boolean {
  const target: DynamicRecord = isDynamicRecord(args.target) ? args.target : {};
  if ([args.pid, args.window_id, target.pid, target.window_id].some((id) => id !== undefined && id !== null))
    return false;
  const texts = [args.app, args.window].filter((text) => typeof text === "string").map(letters);
  return own.names().some((name) => texts.some((text) => letters(name).includes(text)));
}

function letters(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function namesWindow(args: DynamicRecord): boolean {
  const target: DynamicRecord = isDynamicRecord(args.target) ? args.target : {};
  return [args.pid, args.window_id, args.app, args.window, target.pid, target.window_id].some(
    (value) => value !== undefined && value !== null,
  );
}
