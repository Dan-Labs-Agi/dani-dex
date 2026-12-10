import type { TeachTrace } from "@openbot/contracts/ipc";
import type { DynamicRecord } from "@openbot/contracts/runtime-values";
import { Effect } from "effect";
import { type DriverCall, driverReplayPort } from "../backend/teach-desktop-port";
import { desktopReplayExecutor } from "../backend/teach-desktop-executor";
import { type ReplayResult, replayTrace } from "../backend/teach-replay";

/** What the desktop replay needs from the driver: one tool call, answering with the driver's whole reply. */
export interface DesktopDriver {
  callTool(name: string, args: DynamicRecord): Effect.Effect<DynamicRecord | null, unknown>;
}

/** The driver call the port works on. The daemon client answers the call's result, so it is put back in its envelope. */
export function desktopDriverCall(driver: DesktopDriver): DriverCall {
  return async (tool, args) => {
    const result = await Effect.runPromise(driver.callTool(tool, args).pipe(Effect.mapError((cause) => new Error(String(cause)))));
    return result ? { ok: true, result } : null;
  };
}

/**
 * Replays a taught desktop workflow on the whole desktop: the same steps, the same windows, the same elements.
 * It stops where the browser one stops, and it reads every window fresh so it never acts on a stale element.
 */
export function replayTaughtDesktopWorkflow(
  driver: DesktopDriver,
  trace: TeachTrace,
  parameters: Readonly<Record<string, string>> = {},
): Promise<ReplayResult> {
  return replayTrace(trace, desktopReplayExecutor(driverReplayPort(desktopDriverCall(driver))), parameters);
}

/** The tab a browser replay runs in. A browser workflow without one is not a workflow that can run. */
export function requiredTab(tabId: string | undefined): string {
  if (!tabId) throw new Error("This workflow was taught in a browser, so it needs the tabId of one of your tabs.");
  return tabId;
}
