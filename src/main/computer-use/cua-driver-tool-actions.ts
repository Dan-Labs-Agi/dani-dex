import { type DynamicRecord, isDynamicRecord } from "@dani-dex/contracts/runtime-values";

export const RUN_STEPS_TOOL = "run_steps";
const STEP_KEYS = new Set(["tool", "args", "wait_for", "expect", "timeout_ms"]);
const WINDOW_KEYS = ["pid", "window_id", "app", "window"] as const;

export interface ToolAction {
  tool: string;
  args: DynamicRecord;
}

export function toolActions(tool: string, args: DynamicRecord): ToolAction[] {
  if (tool !== RUN_STEPS_TOOL) return [{ tool, args }];
  let context = windowOf(args);
  const actions: ToolAction[] = [];
  for (const raw of Array.isArray(args.steps) ? args.steps : []) {
    const step = readStep(raw);
    if (!step) continue;
    const named = windowOf(step.args);
    if (named) context = named;
    actions.push({ tool: step.tool, args: named || !context ? step.args : { ...context, ...step.args } });
  }
  return actions;
}

function readStep(raw: unknown): ToolAction | null {
  if (!isDynamicRecord(raw)) return null;
  if (typeof raw.tool === "string") {
    if (isDynamicRecord(raw.args)) return { tool: raw.tool, args: raw.args };
    return { tool: raw.tool, args: Object.fromEntries(Object.entries(raw).filter(([key]) => !STEP_KEYS.has(key))) };
  }
  const named = Object.keys(raw).filter((key) => !STEP_KEYS.has(key));
  const tool = named[0];
  if (named.length !== 1 || tool === undefined) return null;
  const args = raw[tool];
  return isDynamicRecord(args) ? { tool, args } : null;
}

function windowOf(args: DynamicRecord): DynamicRecord | null {
  const fields = WINDOW_KEYS.filter((key) => args[key] !== undefined && args[key] !== null);
  return fields.length > 0 ? Object.fromEntries(fields.map((key) => [key, args[key]])) : null;
}
