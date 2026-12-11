import { appendFileSync, readFileSync } from "node:fs";
import { type DynamicRecord, isDynamicRecord } from "@openbot/contracts/runtime-values";
import { type AcpParams, type AcpPeer, type AcpRequest, logEntry, serveFakeAcpAgent } from "../acp-agent";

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

const defaultModel = "dani/auto";
const availableModels = (process.env.FAKE_MODELS?.split(",") ?? [defaultModel]).map((modelId) => ({
  modelId,
  name: modelId === defaultModel ? "Dani Auto" : modelId,
}));
const controlFile = process.env.FAKE_CONTROL;
const scriptedRepliesFile = process.env.FAKE_SCRIPTED_REPLIES;

function scriptedReply(message: string): { answer: string; delayMs: number } | undefined {
  if (!scriptedRepliesFile) return undefined;
  const replies: { prefix: string; answer: string; delayMs: number }[] = JSON.parse(
    readFileSync(scriptedRepliesFile, "utf8"),
  );
  return replies.find(({ prefix }) => message.startsWith(prefix));
}
/** FAKE_CONTROL names a JSON file whose turnMs is read at every turn, so a test can change the pace. */
const replyDelay = (): number => {
  if (controlFile) {
    try {
      const control: { turnMs?: number } = JSON.parse(readFileSync(controlFile, "utf8"));
      if (typeof control.turnMs === "number") return control.turnMs;
    } catch {
      // fall back to FAKE_REPLY_MS
    }
  }
  return Number(process.env.FAKE_REPLY_MS ?? 20);
};
const callMark = process.env.FAKE_CALL_MARK;
const steerReply = process.env.FAKE_STEER_REPLY;
// The wrapper script written by installFakeAgent keeps a newline in a mark as backslash and n.
const holdMark = process.env.FAKE_HOLD_MARK?.replaceAll("\\n", "\n");
const inputsLog = process.env.FAKE_INPUTS;
const logFile = process.env.FAKE_LOG;
const servers = new Map<string, Server[]>();
const sessionModels = new Map<string, string>();
const held = new Map<string, AcpRequest>();
const questionTurns = new Map<string, { prompt: AcpRequest; receiveSteer: (request: AcpRequest | null) => void }>();
let peerOf: AcpPeer | undefined;
let sessions = 0;
let turns = 0;

function logResult(entry: object): void {
  if (logFile) appendFileSync(logFile, `${JSON.stringify(entry)}\n`);
}

function parseBody(text: string): {
  result?: { isError?: boolean; content?: { type: string; text?: string }[] };
  error?: unknown;
} {
  return JSON.parse(text.startsWith("{") ? text : (/^data: (.*)$/mu.exec(text)?.[1] ?? "{}"));
}

async function mcp(server: Server, method: string, id: number, params: object): Promise<ReturnType<typeof parseBody>> {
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
      const value = JSON.parse(candidate);
      if (isDynamicRecord(value)) return value;
    } catch {
      // try the next form
    }
  }
  return null;
}

function finish(peer: AcpPeer, request: AcpRequest, sessionId: string, answer = "Done."): void {
  peer.say(sessionId, answer);
  peer.reply(request, { stopReason: "end_turn" });
}

const open = (request: AcpRequest, peer: AcpPeer, sessionId: string) => {
  peerOf = peer;
  servers.set(sessionId, request.params.mcpServers ?? []);
  const models = { availableModels, currentModelId: sessionModels.get(sessionId) ?? defaultModel };
  peer.reply(request, request.method === "session/new" ? { sessionId, models } : { models });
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
    "session/set_model": (request, peer) => {
      const { sessionId, modelId } = request.params;
      if (sessionId && modelId) sessionModels.set(sessionId, modelId);
      peer.reply(request, {});
    },
    "session/prompt": (request, peer) => {
      const sessionId = request.params.sessionId ?? "";
      const questionTurn = questionTurns.get(sessionId);
      if (questionTurn) {
        logEntry({
          event: "steer",
          sessionId,
          blocks: (request.params.prompt ?? []).flatMap((block) => block.text ?? []),
        });
        questionTurn.receiveSteer(request);
        return;
      }
      turns += 1;
      process.stderr.write(`fake-hermes: ${sessionId} prompt ${turns}\n`);
      const turnId = `turn-${turns}`;
      const text = (request.params.prompt ?? []).map((block) => block.text ?? "").join("\n");
      // The app puts its standing instructions in front of the message. Tests read the message alone.
      const message = text.replace(/^[\s\S]*<\/openbot-developer-instructions>/u, "").trim();
      const scripted = scriptedReply(message);
      const waiting = held.get(sessionId);
      if (inputsLog) appendFileSync(inputsLog, `${JSON.stringify({ text: message })}\n`);
      else if (!callMark || scriptedRepliesFile) {
        logEntry({
          event: "prompt",
          sessionId,
          text: message,
          raw: text,
          model: sessionModels.get(sessionId) ?? defaultModel,
          ...(waiting ? { duringTurn: true } : {}),
        });
      }
      if (scripted) {
        setTimeout(() => finish(peer, request, sessionId, scripted.answer), scripted.delayMs);
        return;
      }
      // Only the assignment holds a turn: the text before the channel JSON. Replayed chat and other sections never do.
      const assignment = (message.split('{"channel":')[0] ?? message).replace(/<<ARGS[\s\S]*?ARGS>>/gu, "");
      if (holdMark && assignment.includes(holdMark)) {
        held.set(sessionId, request);
        return;
      }
      if (waiting && steerReply !== undefined) {
        held.delete(sessionId);
        peer.reply(waiting, { stopReason: "end_turn" });
        setTimeout(() => {
          peer.say(sessionId, steerReply);
          peer.reply(request, { stopReason: "end_turn" });
        }, replyDelay());
        return;
      }
      const current = scriptedRepliesFile ? (message.split("--- current message ---").at(-1) ?? message) : message;
      const calls = callMark && current.includes(callMark) ? [...current.matchAll(/<<ARGS([\s\S]*?)ARGS>>/gu)] : [];
      const match = calls.at(-1);
      if (!match) {
        setTimeout(() => finish(peer, request, sessionId), replyDelay());
        return;
      }
      const parsed = parseArguments(match[1] ?? "{}");
      if (!parsed) {
        process.stderr.write("fake-hermes: the tool call arguments are not JSON\n");
        setTimeout(() => finish(peer, request, sessionId), replyDelay());
        return;
      }
      const { __tool, __direct: _direct, __twice, ...args } = parsed;
      const toolArgs =
        args.taskId === "$CURRENT_TASK" ? { ...args, taskId: /"task":\{[^}]*?"id":"([^"]+)"/u.exec(text)?.[1] } : args;
      const tool = typeof __tool === "string" ? __tool : (process.env.FAKE_DEFAULT_TOOL ?? "");
      process.stderr.write(`fake-hermes: ${sessionId} calls ${tool}\n`);
      if (steerReply !== undefined && tool === "ask_user") {
        const steer = Promise.withResolvers<AcpRequest | null>();
        questionTurns.set(sessionId, { prompt: request, receiveSteer: steer.resolve });
        logEntry({ event: "question", sessionId });
        const result = callTool(sessionId, tool, toolArgs, turnId).catch((error: unknown) =>
          logResult({ turnId, result: null, error: String(error) }),
        );
        void Promise.all([result, steer.promise]).then(([, followUp]) => {
          if (!followUp || !questionTurns.delete(sessionId)) return;
          peer.say(sessionId, steerReply);
          peer.reply(request, { stopReason: "end_turn" });
          peer.reply(followUp, { stopReason: "end_turn" });
        });
        return;
      }
      void callTool(sessionId, tool, toolArgs, turnId)
        .then(() => (__twice ? callTool(sessionId, tool, toolArgs, turnId) : undefined))
        .catch((error: unknown) => logResult({ turnId, result: null, error: String(error) }))
        .then(() => finish(peer, request, sessionId));
    },
  },
  {
    onNotification: (method, params) => {
      if (method !== "session/cancel") return;
      const sessionId = params.sessionId ?? "";
      const questionTurn = questionTurns.get(sessionId);
      if (questionTurn) {
        questionTurns.delete(sessionId);
        questionTurn.receiveSteer(null);
        peerOf?.reply(questionTurn.prompt, { stopReason: "cancelled" });
      }
      const prompt = held.get(sessionId);
      held.delete(sessionId);
      if (prompt) peerOf?.reply(prompt, { stopReason: "cancelled" });
    },
  },
);
