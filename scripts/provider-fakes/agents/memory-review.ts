import { appendFileSync, readFileSync } from "node:fs";
import { type AcpParams, type AcpPeer, type AcpRequest, serveFakeAcpAgent } from "../acp-agent";

if (process.argv.includes("--version")) {
  process.stdout.write("Hermes Agent v0.22.7\n");
  process.exit(0);
}

type Server = NonNullable<AcpParams["mcpServers"]>[number];

interface FakeCall {
  tool: string;
  arguments?: Record<string, string | number>;
  fails?: string;
}

const MODELS = {
  availableModels: [{ modelId: "dani/auto", name: "Dani Auto" }],
  currentModelId: "dani/auto",
};
const LOG = process.env.FAKE_LOG ?? "";
const CONTROL = process.env.FAKE_CONTROL ?? "";
const WRITER = process.env.FAKE_WRITER ?? "";
const REVIEW_MARKER = process.env.FAKE_REVIEW_MARKER ?? "";
const WRITER_MARKER = process.env.FAKE_WRITER_MARKER ?? "";
const CURRENT_MESSAGE = "--- current message ---";
const servers = new Map<string, Server[]>();
const models = new Map<string, string>();
let sessions = 0;
let toolCalls = 0;

const log = (entry: object) => appendFileSync(LOG, `${JSON.stringify(entry)}\n`);

function readAnswer(path: string): { answer: string; delayMs?: number } {
  return JSON.parse(readFileSync(path, "utf8"));
}

async function mcp(server: Server, method: string, id: number, params: object) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  for (const header of server.headers ?? []) headers[header.name] = header.value;
  const response = await fetch(server.url ?? "", {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const text = await response.text();
  const body: {
    result?: { isError?: boolean; content?: { type: string; text?: string }[] };
    error?: unknown;
  } = JSON.parse(text.startsWith("{") ? text : (/^data: (.*)$/mu.exec(text)?.[1] ?? "{}"));
  return body;
}

async function runCall(peer: AcpPeer, sessionId: string, call: FakeCall): Promise<void> {
  toolCalls += 1;
  const toolCallId = `call-${process.pid}-${toolCalls}`;
  const rawInput = call.arguments ?? {};
  peer.update(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId,
    title: call.tool,
    kind: "other",
    status: "in_progress",
    rawInput,
  });
  if (call.fails !== undefined) {
    log({ method: "toolResult", tool: call.tool, result: { success: false } });
    peer.update(sessionId, {
      sessionUpdate: "tool_call_update",
      toolCallId,
      status: "failed",
      content: [{ type: "content", content: { type: "text", text: call.fails } }],
    });
    return;
  }
  const server = (servers.get(sessionId) ?? []).find((entry) => entry.type === "http" && entry.name === "openbot");
  let success = false;
  let output = "";
  if (server) {
    await mcp(server, "initialize", 1, {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "fake-memory-review", version: "1" },
    });
    let answer = await mcp(server, "tools/call", 2, { name: call.tool, arguments: rawInput });
    if (answer.error && !answer.result)
      answer = await mcp(server, "tools/call", 3, { name: `openbot.${call.tool}`, arguments: rawInput });
    success = answer.result !== undefined && answer.result.isError !== true;
    output = (answer.result?.content ?? []).map((item) => item.text ?? "").join("\n");
  }
  log({ method: "toolResult", tool: call.tool, result: { success, output } });
  peer.update(sessionId, {
    sessionUpdate: "tool_call_update",
    toolCallId,
    status: success ? "completed" : "failed",
    rawOutput: { output },
    ...(success ? {} : { content: [{ type: "content", content: { type: "text", text: output || "failed" } }] }),
  });
}

function finish(peer: AcpPeer, request: AcpRequest, sessionId: string, text: string): void {
  peer.say(sessionId, text);
  peer.reply(request, { stopReason: "end_turn" });
}

function open(request: AcpRequest, peer: AcpPeer, sessionId: string): void {
  servers.set(sessionId, request.params.mcpServers ?? []);
  peer.reply(request, request.method === "session/new" ? { sessionId, models: MODELS } : { models: MODELS });
}

serveFakeAcpAgent({
  initialize: (request, peer) =>
    peer.reply(request, {
      protocolVersion: 1,
      agentInfo: { name: "Hermes Agent", version: "0.22.7" },
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true } },
      authMethods: [],
    }),
  "session/new": (request, peer) => {
    sessions += 1;
    open(request, peer, `memory-review-${process.pid}-${sessions}`);
  },
  "session/load": (request, peer) => open(request, peer, request.params.sessionId ?? ""),
  "session/set_model": (request, peer) => {
    models.set(request.params.sessionId ?? "", request.params.modelId ?? "");
    peer.reply(request, {});
  },
  "session/prompt": (request, peer) => {
    const sessionId = request.params.sessionId ?? "";
    const text = (request.params.prompt ?? []).map((block) => block.text ?? "").join("\n");
    const model = models.get(sessionId) ?? MODELS.currentModelId;
    if (WRITER_MARKER && text.includes(WRITER_MARKER)) {
      log({ method: "writer", text, model });
      setTimeout(() => finish(peer, request, sessionId, readAnswer(WRITER).answer), 5);
      return;
    }
    if (REVIEW_MARKER && text.includes(REVIEW_MARKER)) {
      const control = readAnswer(CONTROL);
      log({ method: "review", text, model });
      setTimeout(() => finish(peer, request, sessionId, control.answer), control.delayMs ?? 5);
      return;
    }
    log({ method: "turn", text, model });
    const current = text.split(CURRENT_MESSAGE).at(-1) ?? text;
    const named = /<<CALLS([\s\S]*?)CALLS>>/u.exec(current);
    const calls: FakeCall[] = named ? JSON.parse(named[1] ?? "[]") : [];
    void (async () => {
      for (const call of calls) await runCall(peer, sessionId, call);
    })()
      .catch((error: unknown) => log({ method: "toolResult", error: String(error) }))
      .then(() => setTimeout(() => finish(peer, request, sessionId, "Done."), 5));
  },
});
