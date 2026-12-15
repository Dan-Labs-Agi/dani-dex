import { appendFileSync, readFileSync } from "node:fs";
import { type DynamicRecord, isDynamicRecord } from "@openbot/contracts/runtime-values";
import { type AcpParams, type AcpPeer, type AcpRequest, logCall, logEntry, serveFakeAcpAgent } from "../acp-agent";

// A stand-in for the Hermes executable. `hermes acp --version` and `hermes --version`
// print a version; every other launch serves ACP on stdio and answers each prompt.
//
// Environment:
//   FAKE_LOG        JSONL log. Each prompt is logged as {event: "prompt", sessionId, text} unless FAKE_INPUTS or FAKE_CALL_MARK is set.
//                   Each tool call is logged as {turnId, result: {success, contentItems}, error}.
//   FAKE_INPUTS     optional JSONL log of {text} per prompt, when FAKE_LOG is kept for tool results only.
//   FAKE_CALL_MARK  a prompt holding this text and <<ARGS{"__tool": "...", ...}ARGS>> calls that tool on the
//                   app's "openbot" MCP server and answers once the call returns.
//   FAKE_HOLD_MARK  a prompt holding this text never answers (until cancelled).
//   FAKE_DEFAULT_TOOL  the tool to call when the ARGS carry no __tool.
//   FAKE_REPLY_MS   reply delay in ms (default 20).
if (process.argv.includes("--version")) {
  process.stdout.write("Hermes Agent v0.22.7\n");
  process.exit(0);
}

type Server = NonNullable<AcpParams["mcpServers"]>[number];

const MODELS = {
  availableModels: [{ modelId: "dani/auto", name: "Dani Auto" }],
  currentModelId: "dani/auto",
};
const controlFile = process.env.FAKE_CONTROL;
/** FAKE_CONTROL names a JSON file whose turnMs is read at every turn, so a test can change the pace. */
const replyDelay = (): number => {
  if (controlFile) {
    try {
      const control = JSON.parse(readFileSync(controlFile, "utf8"));
      const turnMs = isDynamicRecord(control) ? control.turnMs : undefined;
      if (typeof turnMs === "number") return turnMs;
    } catch {
      // fall back to FAKE_REPLY_MS
    }
  }
  return Number(process.env.FAKE_REPLY_MS ?? 20);
};
const callMark = process.env.FAKE_CALL_MARK;
// The wrapper script written by installFakeAgent keeps a newline in a mark as backslash and n.
const holdMark = process.env.FAKE_HOLD_MARK?.replaceAll("\\n", "\n");
const inputsLog = process.env.FAKE_INPUTS;
const logFile = process.env.FAKE_LOG;
const servers = new Map<string, Server[]>();
const held = new Map<string, AcpRequest>();
let peerOf: AcpPeer | undefined;
let sessions = 0;
let turns = 0;

function logResult(entry: DynamicRecord): void {
  if (logFile) appendFileSync(logFile, `${JSON.stringify(entry)}\n`);
}

function parseBody(text: string): {
  result?: { isError?: boolean; content?: { type: string; text?: string }[] };
  error?: unknown;
} {
  return JSON.parse(text.startsWith("{") ? text : (/^data: (.*)$/mu.exec(text)?.[1] ?? "{}"));
}

async function mcp(
  server: Server,
  method: string,
  id: number,
  params: DynamicRecord,
): Promise<ReturnType<typeof parseBody>> {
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
  return parseBody(await response.text());
}

async function callTool(sessionId: string, name: string, args: DynamicRecord, turnId: string): Promise<void> {
  logCall({ turnId, tool: name, args });
  const server = (servers.get(sessionId) ?? []).find((entry) => entry.type === "http" && entry.name === "openbot");
  if (!server) {
    logResult({ turnId, tool: name, args, result: null, error: "The session has no openbot MCP server." });
    return;
  }
  await mcp(server, "initialize", 1, {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "fake-hermes", version: "1" },
  });
  let answer = await mcp(server, "tools/call", 2, { name, arguments: args });
  if (answer.error && !answer.result)
    answer = await mcp(server, "tools/call", 3, { name: `openbot.${name}`, arguments: args });
  if (!answer.result) {
    logResult({ turnId, tool: name, args, result: null, error: answer.error ?? "no result" });
    return;
  }
  logResult({
    turnId,
    tool: name,
    args,
    result: {
      success: answer.result.isError !== true,
      contentItems: (answer.result.content ?? []).map((item) => ({ type: "inputText", text: item.text ?? "" })),
    },
    error: null,
  });
}

/** The message may carry the arguments as plain JSON, with raw newlines inside strings, or with escaped quotes. */
function parseArguments(raw: string): DynamicRecord | null {
  const escapeControls = (value: string) => value.replace(/\n/gu, "\\n").replace(/\r/gu, "\\r").replace(/\t/gu, "\\t");
  for (const candidate of [raw, escapeControls(raw), escapeControls(raw.replace(/\\"/gu, '"'))]) {
    try {
      const parsed = JSON.parse(candidate);
      if (isDynamicRecord(parsed)) return parsed;
    } catch {
      // try the next form
    }
  }
  return null;
}

function finish(peer: AcpPeer, request: AcpRequest, sessionId: string): void {
  peer.say(sessionId, "Done.");
  peer.reply(request, { stopReason: "end_turn" });
}

const open = (request: AcpRequest, peer: AcpPeer, sessionId: string) => {
  peerOf = peer;
  servers.set(sessionId, request.params.mcpServers ?? []);
  peer.reply(request, request.method === "session/new" ? { sessionId, models: MODELS } : { models: MODELS });
};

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
      open(request, peer, `hermes-${process.pid}-${sessions}`);
    },
    "session/load": (request, peer) => open(request, peer, request.params.sessionId ?? ""),
    "session/prompt": (request, peer) => {
      const sessionId = request.params.sessionId ?? "";
      turns += 1;
      process.stderr.write(`fake-hermes: ${sessionId} prompt ${turns}\n`);
      const turnId = `turn-${turns}`;
      const text = (request.params.prompt ?? []).map((block) => block.text ?? "").join("\n");
      // The app puts its standing instructions in front of the message. Tests read the message alone.
      const message = text.replace(/^[\s\S]*<\/openbot-developer-instructions>/u, "").trim();
      if (inputsLog) appendFileSync(inputsLog, `${JSON.stringify({ text: message, sessionId, turnId })}\n`);
      else if (!callMark) logEntry({ event: "prompt", sessionId, text: message, raw: text });
      // Only the assignment holds a turn: the text before the channel JSON. Replayed chat and other sections never do.
      const assignment = (message.split('{"channel":')[0] ?? message).replace(/<<ARGS[\s\S]*?ARGS>>/gu, "");
      if (holdMark && assignment.includes(holdMark)) {
        held.set(sessionId, request);
        return;
      }
      // Only what follows the last marker is this turn's ask: the prompt carries the conversation, so an earlier
      // turn's calls come back with it and must not run twice.
      const asked =
        callMark && message.includes(callMark)
          ? [...message.slice(message.lastIndexOf(callMark) + callMark.length).matchAll(/<<ARGS([\s\S]*?)ARGS>>/gu)]
          : [];
      const parsedCalls = asked.flatMap((block) => {
        const parsed = parseArguments(block[1] ?? "{}");
        if (!parsed) process.stderr.write("fake-hermes: the tool call arguments are not JSON\n");
        return parsed ? [parsed] : [];
      });
      if (parsedCalls.length === 0) {
        setTimeout(() => finish(peer, request, sessionId), replyDelay());
        return;
      }
      const callOnce = async (parsed: DynamicRecord) => {
        const { __tool, __direct: _direct, __twice, ...rest } = parsed;
        const args = { ...rest };
        if (args.taskId === "$CURRENT_TASK") args.taskId = /"task":\{[^}]*?"id":"([^"]+)"/u.exec(text)?.[1];
        const tool = typeof __tool === "string" ? __tool : (process.env.FAKE_DEFAULT_TOOL ?? "");
        process.stderr.write(`fake-hermes: ${sessionId} calls ${tool}\n`);
        const run = () =>
          callTool(sessionId, tool, args, turnId).catch((error: unknown) =>
            logResult({ turnId, result: null, error: String(error) }),
          );
        await run();
        if (__twice) await run();
      };
      void parsedCalls
        .reduce((previous, parsed) => previous.then(() => callOnce(parsed)), Promise.resolve())
        .then(() => finish(peer, request, sessionId));
    },
  },
  {
    onNotification: (method, params) => {
      if (method !== "session/cancel") return;
      const sessionId = params.sessionId ?? "";
      const prompt = held.get(sessionId);
      held.delete(sessionId);
      if (prompt) peerOf?.reply(prompt, { stopReason: "cancelled" });
    },
  },
);
