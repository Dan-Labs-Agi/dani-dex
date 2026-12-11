import { appendFileSync, existsSync, readFileSync, type Stats, unwatchFile, watchFile } from "node:fs";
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
//   FAKE_PLANNER    optional module whose default export maps a prompt message to a TurnPlan, or null for the
//                   default answer. Prompts are then logged with their turnId, and cancels as {event: "cancel", sessionId, turnId}.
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
interface ScenarioCall {
  server: string;
  tool: string;
  args?: DynamicRecord;
}

interface Scenario {
  mark: string;
  reply?: string;
  calls?: ScenarioCall[];
  holdFile?: string;
  delegate?: string;
}

const scenarioFile = process.env.FAKE_SCENARIOS;
const fixture: { baseTokens: number; scenarios: Scenario[] } | null = scenarioFile
  ? JSON.parse(readFileSync(scenarioFile, "utf8"))
  : null;
const usage = new Map<string, { characters: number; inputTokens: number; outputTokens: number }>();
const reports = new Map<string, number>();

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

interface TurnPlan {
  thought?: string;
  commentary?: string;
  commands?: string[];
  toolItems?: string[];
  calls?: { tool: string; arguments?: { [key: string]: Json }; fails?: string }[];
  repeatLastCall?: boolean;
  hang?: boolean;
  failure?: string;
  failureData?: { details: string; message?: string };
  stopReason?: string;
  answer?: string;
}

interface PlannedTurn {
  request: AcpRequest;
  sessionId: string;
  turnId: string;
  stopped: boolean;
}

type Planner = (message: string) => TurnPlan | null;

function isPlanner(value: unknown): value is Planner {
  return typeof value === "function";
}

async function loadPlanner(path: string): Promise<Planner> {
  const { default: planner }: { default: unknown } = await import(path);
  if (!isPlanner(planner)) throw new Error(`${path} exports no planner.`);
  return planner;
}

const controlFile = process.env.FAKE_CONTROL;
const scriptedRepliesFile = process.env.FAKE_SCRIPTED_REPLIES;

function scriptedReply(message: string): { answer: string; delayMs: number } | undefined {
  if (!scriptedRepliesFile) return undefined;
  const replies: { prefix: string; answer: string; delayMs: number }[] = JSON.parse(
    readFileSync(scriptedRepliesFile, "utf8"),
  );
  return replies.find(({ prefix }) => message.startsWith(prefix));
}
function turnControl(): { turnMs?: number; releaseFile?: string } {
  if (!controlFile) return {};
  try {
    const control = JSON.parse(readFileSync(controlFile, "utf8"));
    if (!isDynamicRecord(control)) return {};
    return {
      ...(typeof control.turnMs === "number" ? { turnMs: control.turnMs } : {}),
      ...(typeof control.releaseFile === "string" ? { releaseFile: control.releaseFile } : {}),
    };
  } catch {
    return {};
  }
}
const replyDelay = (): number => {
  const { turnMs } = turnControl();
  return typeof turnMs === "number" ? turnMs : Number(process.env.FAKE_REPLY_MS ?? 20);
};
const callMark = process.env.FAKE_CALL_MARK;
const steerReply = process.env.FAKE_STEER_REPLY;
// The wrapper script written by installFakeAgent keeps a newline in a mark as backslash and n.
const holdMark = process.env.FAKE_HOLD_MARK?.replaceAll("\\n", "\n");
const inputsLog = process.env.FAKE_INPUTS;
const logFile = process.env.FAKE_LOG;
const planned = new Map<string, PlannedTurn>();
const planner = process.env.FAKE_PLANNER ? await loadPlanner(process.env.FAKE_PLANNER) : null;
const servers = new Map<string, Server[]>();
const sessionModels = new Map<string, string>();
const held = new Map<string, AcpRequest>();
const questionTurns = new Map<string, { prompt: AcpRequest; receiveSteer: (request: AcpRequest | null) => void }>();
const busyPrompts = new Map<string, AcpRequest[]>();
let peerOf: AcpPeer | undefined;
let sessions = 0;
let turns = 0;

function logResult(entry: DynamicRecord): void {
  if (logFile) appendFileSync(logFile, `${JSON.stringify(entry)}\n`);
}

function parseBody(text: string): {
  result?: { isError?: boolean; content?: { type: string; text?: string }[]; tools?: { name: string }[] };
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

async function callTool(
  sessionId: string,
  name: string,
  args: DynamicRecord,
  turnId: string,
  serverName = "openbot",
  scenarioCall = false,
): Promise<void> {
  const trace = scenarioCall ? { event: "tool-result", sessionId } : {};
  const server = (servers.get(sessionId) ?? []).find((entry) => entry.type === "http" && entry.name === serverName);
  if (!server) {
    logResult({
      ...trace,
      turnId,
      tool: name,
      args,
      result: null,
      error: `The session has no ${serverName} MCP server.`,
    });
    return;
  }
  await mcp(server, "initialize", 1, {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "fake-hermes", version: "1" },
  });
  if (name === "tools/list") {
    const answer = await mcp(server, name, 2, {});
    logResult({ ...trace, turnId, tool: name, tools: answer.result?.tools, error: answer.error });
    return;
  }
  let answer = await mcp(server, "tools/call", 2, { name, arguments: args });
  if (!scenarioCall && answer.error && !answer.result)
    answer = await mcp(server, "tools/call", 3, { name: `openbot.${name}`, arguments: args });
  if (!answer.result) {
    logResult({ ...trace, turnId, tool: name, args, result: null, error: answer.error ?? "no result" });
    return;
  }
  logResult({
    ...trace,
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

async function runScenario(
  request: AcpRequest,
  peer: AcpPeer,
  sessionId: string,
  turnId: string,
  text: string,
  message: string,
  baseTokens: number,
  scenario?: Scenario,
): Promise<void> {
  logEntry({ event: "prompt", sessionId, turnId, text: message, raw: text, scenario: scenario?.mark });
  const counters = usage.get(sessionId) ?? { characters: 0, inputTokens: 0, outputTokens: 0 };
  counters.characters += message.length;
  counters.inputTokens += baseTokens + Math.ceil(counters.characters / 4);
  counters.outputTokens += 100;
  usage.set(sessionId, counters);
  for (const call of scenario?.calls ?? [])
    await callTool(sessionId, call.tool, call.args ?? {}, turnId, call.server, true);

  const toolCallId = `delegate-${turnId}`;
  if (scenario?.delegate) {
    peer.update(sessionId, {
      sessionUpdate: "tool_call",
      toolCallId,
      title: `delegate_task: ${scenario.delegate}`,
      kind: "other",
      status: "in_progress",
      rawInput: { tasks: [{ goal: scenario.delegate }] },
    });
  }
  const holdFile = scenario?.holdFile;
  if (holdFile && existsSync(holdFile)) {
    logEntry({ event: "held", sessionId, turnId });
    while (existsSync(holdFile)) await new Promise((done) => setTimeout(done, 20));
  }
  if (scenario?.delegate)
    peer.update(sessionId, { sessionUpdate: "tool_call_update", toolCallId, status: "completed" });
  const count = scenario ? (reports.get(scenario.mark) ?? 0) + 1 : 0;
  if (scenario) reports.set(scenario.mark, count);
  peer.say(sessionId, scenario?.reply?.replace("{run}", String(count)) ?? "Done.");
  const { inputTokens, outputTokens } = counters;
  peer.reply(request, {
    stopReason: "end_turn",
    usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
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

function finish(peer: AcpPeer, request: AcpRequest, sessionId: string, answer = "Done."): void {
  peer.say(sessionId, answer);
  peer.reply(request, { stopReason: "end_turn" });
}

async function runPlan(peer: AcpPeer, turn: PlannedTurn, plan: TurnPlan): Promise<void> {
  const { sessionId, turnId } = turn;
  let items = 0;
  const toolItem = async (
    title: string,
    kind: "execute" | "other",
    run: () => Promise<unknown>,
    rawInput?: { [key: string]: Json },
    failure?: string,
  ) => {
    items += 1;
    const toolCallId = `${turnId}-tool-${items}`;
    peer.update(sessionId, { sessionUpdate: "tool_call", toolCallId, title, kind, status: "in_progress", rawInput });
    if (failure !== undefined) {
      peer.update(sessionId, {
        sessionUpdate: "tool_call_update",
        toolCallId,
        status: "failed",
        content: [{ type: "content", content: { type: "text", text: failure } }],
      });
      return;
    }
    const rawOutput = await run();
    peer.update(sessionId, { sessionUpdate: "tool_call_update", toolCallId, status: "completed", rawOutput });
  };
  if (plan.thought)
    peer.update(sessionId, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: plan.thought } });
  if (plan.commentary) peer.say(sessionId, plan.commentary);
  for (const command of plan.commands ?? [])
    await toolItem(command, "execute", async () => ({ output: "" }), { command });
  for (const title of plan.toolItems ?? []) await toolItem(title, "other", async () => ({ content: [] }));
  const calls = [...(plan.calls ?? [])];
  for (let call = calls.shift(); call && !turn.stopped; call = calls.shift()) {
    const { tool, arguments: args = {}, fails } = call;
    await toolItem(`mcp__openbot__${tool}`, "other", () => callTool(sessionId, tool, args, turnId), args, fails);
    if (plan.repeatLastCall && calls.length === 0) {
      calls.push(call);
      await new Promise((done) => setTimeout(done, 200));
    }
  }
  if (turn.stopped) return;
  if (plan.hang) return;
  planned.delete(sessionId);
  if (plan.failure !== undefined) {
    peer.fail(turn.request, {
      code: -32603,
      message: plan.failure,
      ...(plan.failureData ? { data: plan.failureData } : {}),
    });
    return;
  }
  setTimeout(() => {
    if (plan.answer) peer.say(sessionId, plan.answer);
    peer.reply(turn.request, { stopReason: plan.stopReason ?? "end_turn" });
  }, replyDelay());
}

const open = (request: AcpRequest, peer: AcpPeer, sessionId: string) => {
  peerOf = peer;
  servers.set(sessionId, request.params.mcpServers ?? []);
  if (fixture)
    logEntry({ event: request.method, sessionId, mcpServers: request.params.mcpServers?.map((server) => server.name) });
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
    "session/close": (request, peer) => {
      if (fixture) logEntry({ event: request.method, sessionId: request.params.sessionId });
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
      if (fixture) {
        const assignment = message.split("\n\n--- current message ---\n").at(-1);
        const routineTask = assignment?.split("\n--- routine task ---\n")[1];
        const scenario = fixture.scenarios.find(({ mark }) => routineTask?.startsWith(`${mark}:`));
        void runScenario(request, peer, sessionId, turnId, text, message, fixture.baseTokens, scenario).catch(
          (error: unknown) => peer.fail(request, { code: -32603, message: String(error) }),
        );
        return;
      }
      if (inputsLog) appendFileSync(inputsLog, `${JSON.stringify({ text: message })}\n`);
      else if (!callMark || scriptedRepliesFile) {
        logEntry({
          event: "prompt",
          sessionId,
          text: message,
          raw: text,
          model: sessionModels.get(sessionId) ?? defaultModel,
          ...(waiting ? { duringTurn: true } : {}),
          ...(planner ? { turnId } : {}),
        });
      }
      if (scripted) {
        setTimeout(() => finish(peer, request, sessionId, scripted.answer), scripted.delayMs);
        return;
      }
      const plan = planner?.(message) ?? null;
      if (plan) {
        const turn = { request, sessionId, turnId, stopped: false };
        planned.set(sessionId, turn);
        void runPlan(peer, turn, plan).catch((error: unknown) =>
          logResult({ turnId, result: null, error: String(error) }),
        );
        return;
      }
      const refusals = busyPrompts.get(sessionId);
      if (refusals) {
        refusals.push(request);
        return;
      }
      const { releaseFile } = turnControl();
      if (releaseFile) {
        const refused: AcpRequest[] = [];
        busyPrompts.set(sessionId, refused);
        const release = (current: Stats) => {
          if (current.nlink === 0) return;
          unwatchFile(releaseFile, release);
          busyPrompts.delete(sessionId);
          finish(peer, request, sessionId);
          for (const prompt of refused)
            peer.fail(prompt, { code: -32603, message: "Busy", data: { details: "session_busy" } });
        };
        watchFile(releaseFile, { interval: 25 }, release);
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
      const turn = planned.get(sessionId);
      if (turn) {
        planned.delete(sessionId);
        turn.stopped = true;
        logEntry({ event: "cancel", sessionId, turnId: turn.turnId });
        peerOf?.reply(turn.request, { stopReason: "cancelled" });
      }
      const prompt = held.get(sessionId);
      held.delete(sessionId);
      if (prompt) peerOf?.reply(prompt, { stopReason: "cancelled" });
    },
  },
);
