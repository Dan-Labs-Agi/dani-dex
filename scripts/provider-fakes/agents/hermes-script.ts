import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type AcpPeer, type AcpRequest, serveFakeAcpAgent } from "../acp-agent";

export type HermesStep = { say: string } | { gate: string } | { tool: string } | { plan: string } | { fail: string };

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
let sessions = 0;

async function passesGate(sessionId: string, name: string): Promise<boolean> {
  while (!existsSync(join(GATES, `${name}.go`))) {
    if (stoppedSessions.has(sessionId)) return false;
    await new Promise((done) => setTimeout(done, 10));
  }
  return true;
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
      peer.reply(request, { sessionId: `hermes-${process.pid}-${sessions}`, models: MODELS });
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
