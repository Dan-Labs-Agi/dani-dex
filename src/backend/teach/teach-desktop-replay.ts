import type { TeachTrace } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { type CuaCall, type CuaCallResult, cuaDesktopPort } from "./cua-desktop-port";
import { desktopReplayExecutor } from "./teach-desktop-executor";
import { type ReplayResult, replayTrace } from "./teach-replay";

function parseRefusal(value: unknown) {
  if (!isDynamicRecord(value)) return undefined;
  const { code, message, ...rest } = value;
  return {
    ...rest,
    ...(typeof code === "string" ? { code } : {}),
    ...(typeof message === "string" ? { message } : {}),
  };
}

function parseStructuredResult(value: unknown): CuaCallResult["structured"] {
  if (!isDynamicRecord(value)) return undefined;
  const { status, refusal, hint, code, ...rest } = value;
  const parsedRefusal = parseRefusal(refusal);
  return {
    ...rest,
    ...(typeof status === "string" ? { status } : {}),
    ...(typeof hint === "string" ? { hint } : {}),
    ...(typeof code === "string" ? { code } : {}),
    ...(parsedRefusal === undefined ? {} : { refusal: parsedRefusal }),
  };
}

/** Reads a driver tool result (MCP shape: content parts, isError, structuredContent) into what the port needs. */
export function cuaCallResult(raw: unknown): CuaCallResult {
  if (!isDynamicRecord(raw)) return { text: "", isError: false, structured: undefined };
  const content: readonly unknown[] = Array.isArray(raw.content) ? raw.content : [];
  const text = content
    .map((part) => (isDynamicRecord(part) && typeof part.text === "string" ? part.text : ""))
    .join("\n");
  const structured = parseStructuredResult(raw.structuredContent);
  return { text, isError: raw.isError === true, structured };
}

/** Runs a taught workflow on the desktop. `callTool` is the driver client's call, so this stays free of the socket. */
export function replayDesktopTeach(
  trace: TeachTrace,
  parameters: Readonly<Record<string, string>>,
  callTool: (...args: Parameters<CuaCall>) => Promise<unknown>,
): Promise<ReplayResult> {
  const call: CuaCall = async (tool, args) => cuaCallResult(await callTool(tool, args));
  return replayTrace(trace, desktopReplayExecutor(cuaDesktopPort(call)), parameters);
}
