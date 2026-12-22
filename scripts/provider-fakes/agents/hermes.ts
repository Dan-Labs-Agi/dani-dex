import { appendFileSync, existsSync, readFileSync } from "node:fs";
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
//   FAKE_HOLD_MARK  a prompt holding this text waits for cancellation or a scripted steer.
//   FAKE_STEER_REPLY  answer a held prompt and its steer together.
//   FAKE_BUSY_MARK  refuse a steer containing this text while the original prompt is held.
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
const sessionModels = new Map<string, string>();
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
const steerReply = process.env.FAKE_STEER_REPLY;
const busyMark = process.env.FAKE_BUSY_MARK;
const inputsLog = process.env.FAKE_INPUTS;
const logFile = process.env.FAKE_LOG;
const servers = new Map<string, Server[]>();
const held = new Map<string, AcpRequest>();
let peerOf: AcpPeer | undefined;
let sessions = 0;
let turns = 0;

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
const reports = new Map<string, number>();

/** Runs the scenario whose mark opens the routine task: its calls, its held file, its delegate, its reply. */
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
  logEntry({
    event: "prompt",
    sessionId,
    turnId,
    text: message,
    raw: text,
    model: sessionModels.get(sessionId) ?? defaultModel,
    scenario: scenario?.mark,
  });
  const counters = turnUsage.get(sessionId) ?? { characters: 0, inputTokens: 0, outputTokens: 0 };
  counters.characters += message.length;
  counters.inputTokens += baseTokens + Math.ceil(counters.characters / 4);
  counters.outputTokens += 100;
  turnUsage.set(sessionId, counters);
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
  logCall({ turnId, tool: name, args });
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
    const listed = await mcp(server, name, 2, {});
    logResult({ ...trace, turnId, tool: name, tools: listed.result?.tools, error: listed.error });
    return;
  }
  let answer = await mcp(server, "tools/call", 2, { name, arguments: args });
  if (answer.error && !answer.result)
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
  const { inputTokens, outputTokens } = turnUsage.get(sessionId) ?? { inputTokens: 0, outputTokens: 0 };
  peer.reply(request, {
    stopReason: "end_turn",
    usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
  });
}

/** The tokens this session has spent so far: four characters a token in, a hundred tokens out a turn. */
function countUsage(sessionId: string, message: string) {
  const counters = turnUsage.get(sessionId) ?? { characters: 0, inputTokens: 0, outputTokens: 0 };
  counters.characters += message.length;
  counters.inputTokens += Math.ceil(counters.characters / 4);
  counters.outputTokens += 100;
  turnUsage.set(sessionId, counters);
  return counters;
}

const open = (request: AcpRequest, peer: AcpPeer, sessionId: string) => {
  peerOf = peer;
  servers.set(sessionId, request.params.mcpServers ?? []);
  if (fixture)
    logEntry({ event: request.method, sessionId, mcpServers: request.params.mcpServers?.map((server) => server.name) });
  const models = { availableModels, currentModelId: sessionModels.get(sessionId) ?? defaultModel };
  peer.reply(request, request.method === "session/new" ? { sessionId, models } : { models });
};

/** What a planner may ask of one turn. Each field is one scripted behaviour the tests drive. */
export interface TurnPlan {
  thought?: string;
  commentary?: string;
  commands?: string[];
  toolItems?: string[];
  calls?: { tool: string; arguments?: DynamicRecord; fails?: string }[];
  repeatLastCall?: boolean;
  hang?: boolean;
  failure?: string;
  failureData?: { details: string; message?: string };
  stopReason?: string;
  answer?: string;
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

interface PlannedTurn {
  request: AcpRequest;
  sessionId: string;
  turnId: string;
  stopped: boolean;
}

const turnUsage = new Map<string, { characters: number; inputTokens: number; outputTokens: number }>();
const planned = new Map<string, PlannedTurn>();

/** Runs one scripted turn: thoughts, commands, tool items, calls, then the answer, with the tokens it reports. */
async function runPlan(peer: AcpPeer, turn: PlannedTurn, plan: TurnPlan, text: string, message: string): Promise<void> {
  const { sessionId, turnId } = turn;
  logEntry({
    event: "prompt",
    sessionId,
    turnId,
    text: message,
    raw: text,
    model: sessionModels.get(sessionId) ?? defaultModel,
  });
  const counters = turnUsage.get(sessionId) ?? { characters: 0, inputTokens: 0, outputTokens: 0 };
  counters.characters += message.length;
  counters.inputTokens += Math.ceil(counters.characters / 4);
  counters.outputTokens += 100;
  turnUsage.set(sessionId, counters);

  let items = 0;
  const toolItem = async (
    title: string,
    kind: "execute" | "other",
    run: () => Promise<unknown>,
    rawInput?: DynamicRecord,
    fails?: string,
  ) => {
    items += 1;
    const toolCallId = `${turnId}-tool-${items}`;
    peer.update(sessionId, { sessionUpdate: "tool_call", toolCallId, title, kind, status: "in_progress", rawInput });
    if (fails !== undefined) {
      peer.update(sessionId, {
        sessionUpdate: "tool_call_update",
        toolCallId,
        status: "failed",
        rawOutput: { isError: true, content: [{ type: "text", text: fails }] },
      });
      logResult({ turnId, tool: title.replace("mcp__openbot__", ""), args: rawInput, result: null, error: fails });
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
    const { inputTokens, outputTokens } = turnUsage.get(sessionId) ?? { inputTokens: 0, outputTokens: 0 };
    peer.reply(turn.request, {
      stopReason: plan.stopReason ?? "end_turn",
      usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
    });
  }, replyDelay());
}

const scriptedRepliesFile = process.env.FAKE_SCRIPTED_REPLIES;

/** A reply the test scripts per prompt prefix, so a turn can answer with an exact body and pace. */
function scriptedReply(message: string): { answer: string; delayMs: number } | undefined {
  if (!scriptedRepliesFile) return undefined;
  const replies: { prefix: string; answer: string; delayMs: number }[] = JSON.parse(
    readFileSync(scriptedRepliesFile, "utf8"),
  );
  return replies.find(({ prefix }) => message.startsWith(prefix));
}

const planner = process.env.FAKE_PLANNER ? await loadPlanner(process.env.FAKE_PLANNER) : null;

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
      // In call-mark mode every log line is a tool result, as with prompts: a close line there reads as a result.
      if (!callMark) logEntry({ event: request.method, sessionId: request.params.sessionId });
      peer.reply(request, {});
    },
    "session/prompt": (request, peer) => {
      const sessionId = request.params.sessionId ?? "";
      turns += 1;
      process.stderr.write(`fake-hermes: ${sessionId} prompt ${turns}\n`);
      const turnId = `turn-${turns}`;
      const text = (request.params.prompt ?? []).map((block) => block.text ?? "").join("\n");
      // The app puts its standing instructions in front of the message. Tests read the message alone.
      const message = text.replace(/^[\s\S]*<\/openbot-developer-instructions>/u, "").trim();
      countUsage(sessionId, message);
      if (fixture) {
        const assignment = message.split("\n\n--- current message ---\n").at(-1);
        const routineTask = assignment?.split("\n--- routine task ---\n")[1];
        const scenario = fixture.scenarios.find(({ mark }) => routineTask?.startsWith(`${mark}:`));
        void runScenario(request, peer, sessionId, turnId, text, message, fixture.baseTokens, scenario).catch(
          (error: unknown) => peer.fail(request, { code: -32603, message: String(error) }),
        );
        return;
      }
      const scripted = scriptedReply(message);
      if (scripted) {
        if (inputsLog) appendFileSync(inputsLog, `${JSON.stringify({ text: message, sessionId, turnId })}\n`);
        else if (!callMark || scriptedRepliesFile)
          logEntry({
            event: "prompt",
            sessionId,
            turnId,
            text: message,
            raw: text,
            model: sessionModels.get(sessionId) ?? defaultModel,
          });
        setTimeout(() => finish(peer, request, sessionId, scripted.answer), scripted.delayMs);
        return;
      }
      if (planner) {
        const plan = planner(message);
        if (plan) {
          const turn: PlannedTurn = { request, sessionId, turnId, stopped: false };
          planned.set(sessionId, turn);
          void runPlan(peer, turn, plan, text, message).catch((error: unknown) =>
            logResult({ turnId, result: null, error: String(error) }),
          );
          return;
        }
      }
      const running = steerReply && held.get(sessionId);
      if (inputsLog) appendFileSync(inputsLog, `${JSON.stringify({ text: message, sessionId, turnId })}\n`);
      else if (!callMark || scriptedRepliesFile)
        logEntry({
          event: "prompt",
          sessionId,
          turnId,
          text: message,
          raw: text,
          model: sessionModels.get(sessionId) ?? defaultModel,
          ...(running ? { duringTurn: true } : {}),
        });
      if (running) {
        if (busyMark && message.includes(busyMark)) {
          peer.fail(request, { code: -32603, message: "Session busy", data: { details: "session_busy" } });
          return;
        }
        held.delete(sessionId);
        peer.reply(running, { stopReason: "end_turn" });
        finish(peer, request, sessionId, steerReply);
        return;
      }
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
          ? [...message.slice(message.lastIndexOf(callMark)).matchAll(/<<ARGS([\s\S]*?)ARGS>>/gu)]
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
