import type { TeachStep, TeachTrace } from "@openbot/contracts/ipc";
import { parameterName } from "./teach-skill-draft";

/** What a replay needs from the screen. The browser and the desktop each provide one. */
export interface ReplayExecutor {
  /** Finds the step's target now. Null when it is not there. Never guesses a different element. */
  locate(step: TeachStep): Promise<unknown | null>;
  perform(step: TeachStep, handle: unknown, value: string | undefined): Promise<void>;
}

export type ReplayStop = "missing_parameter" | "missing_target" | "action_failed";

export type ReplayResult =
  | { status: "completed"; done: number }
  | { status: "stopped"; at: number; done: number; reason: ReplayStop; detail: string };

const ACTIONS_WITH_TARGET: ReadonlySet<TeachStep["action"]> = new Set(["click", "double_click", "type", "select"]);

/** Names of the values a replay must be given, in step order. Same names the skill draft shows. */
export function replayParameters(trace: TeachTrace): Map<number, string> {
  const used = new Set<string>();
  const names = new Map<number, string>();
  for (const step of trace.steps) {
    if (step.action === "type" && (step.masked || step.value === undefined)) {
      names.set(step.index, parameterName(step, used));
    }
  }
  return names;
}

/**
 * Runs a taught workflow step by step. It stops at the first step that cannot be done exactly as taught:
 * a missing parameter, a target that is not on screen, or an action that fails. It never skips ahead,
 * never clicks a look-alike, and never writes a typed value into the result.
 */
export async function replayTrace(
  trace: TeachTrace,
  executor: ReplayExecutor,
  parameters: Readonly<Record<string, string>> = {},
): Promise<ReplayResult> {
  const names = replayParameters(trace);
  for (const [, name] of names) {
    if (parameters[name] === undefined) {
      const step = [...names].find(([, candidate]) => candidate === name)?.[0] ?? 0;
      return { status: "stopped", at: step, done: 0, reason: "missing_parameter", detail: `Needs a value for ${name}.` };
    }
  }
  let done = 0;
  for (const step of trace.steps) {
    if (step.action === "note" || step.action === "wait") {
      done += 1;
      continue;
    }
    let handle: unknown = null;
    if (ACTIONS_WITH_TARGET.has(step.action) || step.target !== undefined) {
      handle = await executor.locate(step).catch(() => null);
      if (handle === null && ACTIONS_WITH_TARGET.has(step.action)) {
        return {
          status: "stopped",
          at: step.index,
          done,
          reason: "missing_target",
          detail: (() => {
            const name = step.target?.label ?? step.target?.text;
            const role = step.target?.role;
            if (name === undefined && role === undefined)
              return `Step ${step.index + 1}: this step was recorded without a target, so it cannot be replayed.`;
            return `Step ${step.index + 1}: the ${role ?? "element"} "${name ?? ""}" is not on screen.`;
          })(),
        };
      }
    }
    const name = names.get(step.index);
    const value = name === undefined ? step.value : parameters[name];
    try {
      await executor.perform(step, handle, value);
    } catch (error) {
      return {
        status: "stopped",
        at: step.index,
        done,
        reason: "action_failed",
        detail: `Step ${step.index + 1} failed: ${error instanceof Error ? error.message.replace(value ?? "\u0000", "***") : "unknown error"}`,
      };
    }
    done += 1;
  }
  return { status: "completed", done };
}
