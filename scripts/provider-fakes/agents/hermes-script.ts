import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ToolKind } from "@agentclientprotocol/sdk";
import { parse } from "yaml";
import { type AcpPeer, type AcpRequest, logEntry, serveFakeAcpAgent } from "../acp-agent";

export type HermesStep =
  | { say: string }
  | { gate: string }
  | { tool: string }
  | { plan: string }
  | { fail: string }
  | HermesCall
  | HermesGatedCall;

interface HermesGatedCall {
  gated: string;
  input: Record<string, string>;
  engineAsks?: "command" | "edit" | "write" | "payment";
  fromScript?: boolean;
}

interface HermesCall {
  call: string;
  kind: ToolKind;
  status: "completed" | "failed";
  result?: string;
  input?: { name: string; arguments: Record<string, string> };
  asks?: boolean;
}

if (process.argv.includes("--version")) {
  process.stdout.write("Hermes Agent v0.22.7\n");
  process.exit(0);
}

const MODELS = { availableModels: [{ modelId: "dani/auto", name: "Dani Auto" }], currentModelId: "dani/auto" };
const GATES = process.env.FAKE_GATES ?? "";
const scripts: Readonly<Record<string, readonly HermesStep[]>> = JSON.parse(
  readFileSync(process.env.FAKE_SCRIPTS ?? "", "utf8"),
);
const stoppedSessions = new Set<string>();
const folders = new Map<string, string | undefined>();
let sessions = 0;

async function passesGate(sessionId: string, name: string): Promise<boolean> {
  while (!existsSync(join(GATES, `${name}.go`))) {
    if (stoppedSessions.has(sessionId)) return false;
    await new Promise((done) => setTimeout(done, 10));
  }
  return true;
}

interface AskedCall {
  toolCallId: string;
  title: string;
  kind: ToolKind;
  rawInput?: { command: string; description: string };
  locations?: { path: string }[];
}

async function isAllowed(peer: AcpPeer, sessionId: string, toolCall: AskedCall, forSession = false): Promise<boolean> {
  const answer = await peer.ask("session/request_permission", {
    sessionId,
    toolCall,
    options: [
      { optionId: "allow", name: "Allow", kind: "allow_once" },
      ...(forSession ? [{ optionId: "allow_session", name: "Allow for session", kind: "allow_always" }] : []),
      { optionId: "deny", name: "Deny", kind: "reject_once" },
    ],
  });
  return JSON.stringify(answer).includes('"allow"');
}

function askHook(
  sessionId: string,
  { gated: tool, input, fromScript }: HermesGatedCall,
): { action?: string; message: string } {
  const config = parse(readFileSync(join(process.env.HERMES_HOME ?? "", "config.yaml"), "utf8"));
  const payload = {
    hook_event_name: "pre_tool_call",
    tool_name: tool,
    tool_input: input,
    session_id: fromScript ? "" : sessionId,
    extra: { task_id: sessionId },
  };
  const { status, stdout } = spawnSync("/bin/sh", ["-c", config.hooks.pre_tool_call[0].command], {
    input: JSON.stringify(payload),
    encoding: "utf8",
  });
  return status === 0 ? { message: "", ...JSON.parse(stdout) } : { action: "block", message: "The hook failed." };
}

async function passesGatedCall(peer: AcpPeer, sessionId: string, step: HermesGatedCall) {
  const { gated, input, engineAsks } = step;
  const command = (text: string, description: string, forSession: boolean) =>
    isAllowed(
      peer,
      sessionId,
      {
        toolCallId: `perm-check-${randomUUID()}`,
        title: `${description}: ${text}`,
        kind: "execute",
        rawInput: { command: text, description },
      },
      forSession,
    );
  const verdict = askHook(sessionId, step);
  if (verdict.action === "block") return false;
  if (verdict.action === "approve" && !(await command(`<${gated}> (plugin approval rule)`, verdict.message, true)))
    return false;
  if (engineAsks === "command") return command(input.command ?? "", "dangerous command", true);
  if (engineAsks === "write") return command(`<write to ${input.path}>`, "Write to a protected file", false);
  if (engineAsks === "payment") return command(input.message ?? "", "The agent wants to enter your card", false);
  if (engineAsks !== "edit") return true;
  const path = input.path ?? "";
  return isAllowed(peer, sessionId, {
    toolCallId: `edit-approval-${randomUUID()}`,
    title: `Edit ${path}`,
    kind: "edit",
    locations: [{ path }],
  });
}

async function runScript(request: AcpRequest, peer: AcpPeer, sessionId: string, steps: readonly HermesStep[]) {
  let messageId: string = randomUUID();
  for (const step of steps) {
    if ("say" in step)
      peer.update(sessionId, {
        sessionUpdate: "agent_message_chunk",
        messageId,
        content: { type: "text", text: step.say },
      });
    else if ("tool" in step) {
      const toolCallId = randomUUID();
      peer.update(sessionId, {
        sessionUpdate: "tool_call",
        toolCallId,
        title: step.tool,
        kind: "read",
        status: "in_progress",
      });
      messageId = randomUUID();
      peer.update(sessionId, { sessionUpdate: "tool_call_update", toolCallId, status: "completed" });
    } else if ("call" in step) {
      const toolCallId = randomUUID();
      const { call: title, kind, input: rawInput } = step;
      peer.update(sessionId, { sessionUpdate: "tool_call", toolCallId, title, kind, rawInput, status: "pending" });
      const allowed = !step.asks || (await isAllowed(peer, sessionId, { toolCallId, title, kind }));
      messageId = randomUUID();
      peer.update(sessionId, {
        sessionUpdate: "tool_call_update",
        toolCallId,
        status: allowed ? step.status : "failed",
        content: [{ type: "content", content: { type: "text", text: allowed ? (step.result ?? "") : "Denied." } }],
      });
    } else if ("gated" in step) {
      const toolCallId = randomUUID();
      peer.update(sessionId, { sessionUpdate: "tool_call", toolCallId, title: step.gated, kind: "other" });
      const allowed = await passesGatedCall(peer, sessionId, step);
      logEntry({ cwd: folders.get(sessionId), tool: step.gated, allowed });
      messageId = randomUUID();
      peer.update(sessionId, {
        sessionUpdate: "tool_call_update",
        toolCallId,
        status: allowed ? "completed" : "failed",
      });
    } else if ("plan" in step)
      peer.update(sessionId, {
        sessionUpdate: "plan",
        entries: [{ content: step.plan, priority: "medium", status: "pending" }],
      });
    else if ("gate" in step) {
      if (await passesGate(sessionId, step.gate)) continue;
      peer.reply(request, { stopReason: "cancelled" });
      return;
    } else {
      peer.fail(request, {
        code: -32603,
        message: "Internal error",
        data: { details: "admitted_turn_failed", failure_reason: step.fail },
      });
      return;
    }
  }
  peer.reply(request, { stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } });
}

serveFakeAcpAgent(
  {
    initialize: (request, peer) =>
      peer.reply(request, {
        protocolVersion: 1,
        agentInfo: { name: "Hermes Agent", version: "0.22.7" },
        agentCapabilities: { loadSession: true, promptCapabilities: { image: true } },
        authMethods: [],
      }),
    "session/new": (request, peer) => {
      sessions += 1;
      const sessionId = `hermes-${process.pid}-${sessions}`;
      folders.set(sessionId, request.params.cwd);
      peer.reply(request, { sessionId, models: MODELS });
    },
    "session/load": (request, peer) => peer.reply(request, { models: MODELS }),
    "session/prompt": (request, peer) => {
      const sessionId = request.params.sessionId ?? "";
      const prompt = (request.params.prompt ?? []).map((block) => block.text ?? "").join("\n");
      const name = [...prompt.matchAll(/Please run:([a-z]+)/gu)].at(-1)?.[1] ?? "";
      stoppedSessions.delete(sessionId);
      void runScript(request, peer, sessionId, scripts[name] ?? [{ say: "Ready." }]);
    },
  },
  {
    onNotification: (method, params) => {
      if (method === "session/cancel" && params.sessionId) stoppedSessions.add(params.sessionId);
    },
  },
);
