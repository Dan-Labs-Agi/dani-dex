import type { TeachTrace } from "@openbot/contracts/ipc";
import { type CuaCall, type CuaCallResult, cuaDesktopPort } from "./cua-desktop-port";
import { desktopReplayExecutor } from "./teach-desktop-executor";
import { type ReplayResult, replayTrace } from "./teach-replay";

/** Reads a driver tool result (MCP shape: content parts, isError, structuredContent) into what the port needs. */
export function cuaCallResult(raw: unknown): CuaCallResult {
  const record = (raw && typeof raw === "object" ? raw : {}) as {
    content?: Array<{ text?: unknown }>;
    isError?: unknown;
    structuredContent?: CuaCallResult["structured"];
  };
  const text = (record.content ?? []).map((part) => (typeof part.text === "string" ? part.text : "")).join("\n");
  return { text, isError: record.isError === true, structured: record.structuredContent };
}

/** Runs a taught workflow on the desktop. `callTool` is the driver client's call, so this stays free of the socket. */
export function replayDesktopTeach(
  trace: TeachTrace,
  parameters: Readonly<Record<string, string>>,
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>,
): Promise<ReplayResult> {
  const call: CuaCall = async (tool, args) => cuaCallResult(await callTool(tool, args));
  return replayTrace(trace, desktopReplayExecutor(cuaDesktopPort(call)), parameters);
}
