import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, defaultProviderModel } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import type { ToolGate } from "../../../src/backend/agent/goals/tool-gate";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import type { ClaudeCliInfo } from "../../../src/backend/process/cli";
import type {
  AppServerNotification,
  AppServerRequest,
  RequestId,
  ResponseDecoder,
} from "../../../src/backend/protocol";
import { getString } from "../../../src/backend/protocol";
import type { AgentClient, DiagnosticOrigin } from "../../../src/backend/providers/agent-client";
import { providerSync } from "../../../src/backend/providers/provider-client-effects";
import type { ReadProviderHistory } from "../../../src/backend/providers/provider-history";
import { assertOnlyGrows, ChatWindow } from "./live-answer-window";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/claude-live-answer-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-claude-live-answer-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const claudeConfig = join(home, ".claude");
const projectsDir = join(claudeConfig, "projects", "stand-in");
const gatesDir = join(root, "gates");
const claudeExecutable = join(root, "claude");
const CLAUDE_MODEL = defaultProviderModel("claude");
const WORKING_TEXT = "I will look at the files.";

process.env.HOME = home;
process.env.DANI_DEX_CLAUDE_PATH = claudeExecutable;
process.env.CLAUDE_CONFIG_DIR = claudeConfig;
mkdirSync(projectsDir, { recursive: true });
mkdirSync(gatesDir, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { ClaudeAgentClient } = await import("../../../src/backend/providers/claude/claude-client");
const { importProviderHistory } = await import("../../../src/backend/providers/provider-history-import");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");

const STAND_IN_CLAUDE = `#!${process.execPath}
const fs = require("node:fs");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const args = process.argv.slice(2);
if (args.includes("--version")) {
  process.stdout.write("2.1.330 (Claude Code)\\n");
  process.exit(0);
}
const option = (name) => {
  const index = args.findIndex((arg) => arg === name || arg.startsWith(name + "="));
  if (index < 0) return null;
  return args[index] === name ? (args[index + 1] ?? null) : args[index].slice(name.length + 1);
};
const sessionId = option("--resume") ?? option("--session-id") ?? randomUUID();
const transcript = join(${JSON.stringify(projectsDir)}, sessionId + ".jsonl");
const write = (...messages) => process.stdout.write(messages.map((message) => JSON.stringify(message) + "\\n").join(""));
let parentUuid = null;
const save = (entry) => {
  fs.appendFileSync(transcript, JSON.stringify({ ...entry, parentUuid, sessionId, timestamp: new Date().toISOString(), isSidechain: false }) + "\\n");
  parentUuid = entry.uuid;
};
const frame = (message) => ({ uuid: randomUUID(), parent_tool_use_id: null, session_id: sessionId, ...message });
const waiting = new Map();
const canUse = (tool_name, input, tool_use_id) => new Promise((answered) => {
  const request_id = randomUUID();
  waiting.set(request_id, answered);
  write({ type: "control_request", request_id, request: { subtype: "can_use_tool", tool_name, input, tool_use_id } });
});
let interrupted = false;
class Interrupted extends Error {}
const gate = async (name) => {
  fs.writeFileSync(join(${JSON.stringify(gatesDir)}, name + ".at"), "");
  while (!fs.existsSync(join(${JSON.stringify(gatesDir)}, name + ".go"))) {
    if (interrupted) throw new Interrupted();
    await new Promise((done) => setTimeout(done, 10));
  }
};
const turnOf = (prompt) => {
  const taken = { user_message_uuid: prompt.uuid, user_message_uuids: [prompt.uuid] };
  let messageId = "";
  let first = true;
  const event = (value, fields = {}) => frame({ ...fields, type: "stream_event", event: value });
  const words = (text) => event({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } });
  const open = () => {
    messageId = "msg_" + randomUUID();
    write(event({ type: "message_start", message: { id: messageId, type: "message", role: "assistant", content: [] } }, first ? taken : {}));
    first = false;
  };
  const confirm = (content) => {
    const uuid = randomUUID();
    const message = { id: messageId, type: "message", role: "assistant", model: ${JSON.stringify(CLAUDE_MODEL)}, content,
      stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } };
    save({ type: "assistant", uuid, message });
    write(frame({ type: "assistant", uuid, message }));
  };
  const confirmText = (text) => confirm([{ type: "text", text }]);
  const callTool = (name, input) => {
    const id = "toolu_" + randomUUID();
    write(event({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id, name, input: {} } }));
    confirm([{ type: "tool_use", id, name, input }]);
    return id;
  };
  const endTool = (id, output, toolUseResult, is_error = false) => {
    const uuid = randomUUID();
    const message = { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: output, is_error }] };
    save({ type: "user", uuid, message });
    write(frame({ type: "user", uuid, message, tool_use_result: toolUseResult ?? output }));
    return id;
  };
  const tool = (name, input, output, toolUseResult, failed) =>
    endTool(callTool(name, input), output, toolUseResult, failed);
  const askedTool = async (name, input, output) => {
    const id = callTool(name, input);
    const answer = await canUse(name, input, id);
    const denied = answer.behavior === "deny";
    endTool(id, denied ? answer.message : output, undefined, denied);
  };
  const think = (thinking) => write(event({ type: "content_block_start", index: 1, content_block: { type: "thinking", thinking: "" } }),
    event({ type: "content_block_delta", index: 1, delta: { type: "thinking_delta", thinking } }));
  const result = (fields) => write(frame({ duration_ms: 1, duration_api_ms: 1, num_turns: 1, total_cost_usd: 0,
    usage: { input_tokens: 1, output_tokens: 1 }, permission_denials: [], ...taken, ...fields, type: "result" }));
  const done = (text) => {
    confirmText(text);
    result({ subtype: "success", is_error: false, result: text, terminal_reason: "completed" });
  };
  return { open, words, say: (text) => write(words(text)), confirmText, tool, callTool, endTool, askedTool, think, result, done };
};
const scenarios = {
  async tool({ open, say, confirmText, tool, done }) {
    open();
    say("I will look ");
    await gate("tool-text");
    say("at the files.");
    confirmText(${JSON.stringify(WORKING_TEXT)});
    tool("Bash", { command: "ls" }, "a.txt");
    await gate("tool-end");
    open();
    say("There is ");
    await gate("tool-answer");
    say("one file.");
    done("There is one file.");
  },
  async retry({ open, say, done }) {
    open();
    say("The answer is 4");
    await gate("retry");
    open();
    say("The answer ");
    say("is 42.");
    done("The answer is 42.");
  },
  async rewrite({ open, say, done }) {
    open();
    say("One two three");
    await gate("rewrite");
    open();
    say("Four five six");
    say(" seven eight.");
    done("Four five six seven eight.");
  },
  async shorter({ open, say, done }) {
    open();
    say("Red green blue");
    await gate("shorter");
    open();
    say("Red green");
    done("Red green");
  },
  async background({ open, words, say, tool, done }) {
    open();
    const task = tool("Agent", { description: "Look around", prompt: "Look.", run_in_background: true }, "Started.",
      { isAsync: true, status: "async_launched" });
    open();
    const step = { role: "assistant", content: [{ type: "text", text: "I look." }] };
    write(words("First part "), frame({ type: "assistant", parent_tool_use_id: task, message: step }), words("second part"));
    await gate("background");
    say(" third part.");
    done("First part second part third part.");
  },
  async stop({ open, say, confirmText, tool }) {
    open();
    say(${JSON.stringify(WORKING_TEXT)});
    confirmText(${JSON.stringify(WORKING_TEXT)});
    tool("Bash", { command: "ls" }, "a.txt");
    open();
    say("The long answer starts");
    await gate("stop");
  },
  async marker({ open, say, done }) {
    open();
    say("[[no-");
    await gate("marker");
    say("update]]");
    done("[[no-update]]");
  },
  async channel({ open, say, done }) {
    open();
    say("Channel answer ");
    await gate("channel");
    say("is complete.");
    done("Channel answer is complete.");
  },
  async silent({ open, say, confirmText, think, result, done }) {
    open();
    const attempts = join(${JSON.stringify(gatesDir)}, "silent.at");
    if (fs.existsSync(attempts)) {
      say("The second run answers.");
      done("The second run answers.");
      return;
    }
    fs.writeFileSync(attempts, "");
    say("I read the question.");
    confirmText("I read the question.");
    think("There is nothing to add.");
    result({ subtype: "success", is_error: false, result: "", terminal_reason: "completed" });
  },
  async steps({ open, tool, callTool, endTool, askedTool, done }) {
    open();
    const options = [{ label: "Blue", description: "The sky" }, { label: "Red", description: "The rose" }];
    await askedTool("AskUserQuestion", { questions: [{ header: "Color", question: "Which color?", options }] }, "Blue");
    open();
    await askedTool("Bash", { command: "rm -rf build" }, "");
    open();
    tool("Bash", { command: "bun test" }, "Exit code 1\\n2 tests failed", undefined, true);
    open();
    tool("Edit", { file_path: "/tmp/a.txt" }, "The text is not in the file.", undefined, true);
    open();
    tool("Edit", { file_path: "/tmp/a.txt" }, "Done.");
    open();
    tool("Skill", { skill: "weekly-report" }, "Read.");
    open();
    tool("mcp__linear__create_issue", {}, "Made.");
    open();
    const helper = callTool("Agent", { description: "Look around", prompt: "Look." });
    const inner = { role: "assistant", content: [{ type: "tool_use", id: "toolu_inner", name: "Read", input: { file_path: "/tmp/a.txt" } }] };
    const innerEnd = { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_inner", content: "Read." }] };
    write(frame({ type: "assistant", parent_tool_use_id: helper, message: inner }));
    write(frame({ type: "user", parent_tool_use_id: helper, message: innerEnd }));
    endTool(helper, "I looked.");
    open();
    done("The steps are done.");
  },
  async other({ open, say, done }) {
    open();
    say("Done.");
    done("Done.");
  },
};
const run = async (prompt) => {
  save({ type: "user", uuid: prompt.uuid, message: prompt.message });
  const name = [...JSON.stringify(prompt.message).matchAll(/run:([a-z]+)/g)].at(-1)?.[1] ?? "other";
  const turn = turnOf(prompt);
  interrupted = false;
  try {
    await scenarios[name](turn);
  } catch (error) {
    if (!(error instanceof Interrupted)) throw error;
    turn.result({ subtype: "error_during_execution", is_error: true, errors: [], terminal_reason: "aborted_streaming" });
  }
};
let running = Promise.resolve();
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let newline = buffer.indexOf("\\n");
  while (newline >= 0) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    newline = buffer.indexOf("\\n");
    if (!line) continue;
    const message = JSON.parse(line);
    if (message.type === "control_request") {
      if (message.request?.subtype === "interrupt") interrupted = true;
      write({ type: "control_response", response: { subtype: "success", request_id: message.request_id, response: {} } });
    } else if (message.type === "control_response") {
      waiting.get(message.response.request_id)?.(message.response.response);
      waiting.delete(message.response.request_id);
    } else if (message.type === "user") running = running.then(() => run(message));
  }
});
process.stdin.on("end", () => process.exit(0));
`;

interface ClientEvents {
  notification: [notification: AppServerNotification];
  request: [request: AppServerRequest];
  exit: [error: Error];
  diagnostic: [message: string, origin?: DiagnosticOrigin];
}

class ClaudeStandIn extends EventEmitter<ClientEvents> implements AgentClient {
  readonly provider = "claude";
  readonly contextCompaction = "native";
  readonly #real: InstanceType<typeof ClaudeAgentClient>;
  readonly provisionalAnswers: boolean;
  readonly readHistory: ReadProviderHistory;

  constructor(cli: ClaudeCliInfo) {
    super();
    const gate: ToolGate = ({ input }) => ({
      decision: getString(input, "command")?.startsWith("rm ") ? "ask" : "allow",
      message: "rm -rf build",
    });
    this.#real = new ClaudeAgentClient(
      cli,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      gate,
    );
    this.provisionalAnswers = this.#real.provisionalAnswers;
    this.readHistory = this.#real.readHistory;
    this.#real.on("notification", (notification) => this.emit("notification", notification));
    this.#real.on("request", (request) => this.emit("request", request));
    this.#real.on("diagnostic", (message) => this.emit("diagnostic", message));
    this.#real.on("exit", (error) => this.emit("exit", error));
  }

  get running(): boolean {
    return this.#real.running;
  }

  start(): void {
    this.#real.start();
  }

  stop() {
    return this.#real.stop();
  }

  canReleaseProcess = () => this.#real.canReleaseProcess();

  releaseThread(externalThreadId: string) {
    return this.#real.releaseThread(externalThreadId);
  }

  releaseIdleThreads() {
    return this.#real.releaseIdleThreads();
  }

  request<T>(method: string, params: unknown, decoder: ResponseDecoder<T>, timeoutMs?: number) {
    if (!this.#real.running) return this.#real.request(method, params, decoder, timeoutMs);
    switch (method) {
      case "account/read":
        return providerSync(() => decoder({ account: { type: "claude", email: "claude@example.com" } }));
      case "account/rateLimits/read":
        return providerSync(() => decoder({ rateLimits: null, rateLimitsByLimitId: null }));
      case "model/list":
        return providerSync(() => decoder({ data: [{ model: CLAUDE_MODEL, displayName: "Claude" }] }));
      default:
        return this.#real.request(method, params, decoder, timeoutMs);
    }
  }

  notify(): void {
    this.#real.notify();
  }

  respond(id: RequestId, result: unknown): void {
    this.#real.respond(id, result);
  }

  respondError(id: RequestId, error: Parameters<AgentClient["respondError"]>[1]): void {
    this.#real.respondError(id, error);
  }
}

const report: { checks: Record<string, readonly string[]>; passed: boolean; error?: string } = {
  checks: {},
  passed: false,
};

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

const atGate = (name: string) => waitFor(`the stand-in at ${name}`, () => existsSync(join(gatesDir, `${name}.at`)));
const openGate = (name: string) => writeFileSync(join(gatesDir, `${name}.go`), "");

await writeFile(claudeExecutable, STAND_IN_CLAUDE, { mode: 0o755 });
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const clients: ClaudeStandIn[] = [];
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "claude",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "claude"),
  clientFactory: (_provider, cli) => {
    const client = new ClaudeStandIn(cli);
    clients.push(client);
    return client;
  },
});

try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Live",
      description: "Checks the live answers of a Claude agent.",
      avatarSeed: "live",
      avatarHue: null,
      initialMessage: "First message.",
      provider: "claude",
      model: CLAUDE_MODEL,
    }),
  );
  const window = new ChatWindow(agent.id);
  agents.on("event", (event) => window.apply(event));
  const idle = () =>
    agents
      .listQueue(agent.id)
      .deliveries.every((delivery) => ["completed", "failed", "interrupted", "cancelled"].includes(delivery.status));
  await waitFor("the first turn to end", () => agents.listQueue(agent.id).deliveries.length > 0 && idle());
  const threadId = store.list().find((item) => item.id === agent.id)?.threadId;
  assert.ok(threadId, "The agent has a chat thread.");

  const send = (scenario: string) =>
    runCauseEffect(agents.sendMessage({ agentId: agent.id, text: `Please run:${scenario}` }));
  const live = async (text: string) => {
    const message = await waitFor(`the window to show "${text}"`, () => window.find(text));
    assert.equal(message.status, "streaming", `"${text}" shows while the turn runs.`);
    assert.notEqual(message.itemType, "commentary", `"${text}" shows as an answer.`);
    return message;
  };
  const ended = async (text: string) => {
    const message = await waitFor(`the answer "${text}"`, () => {
      const found = window.find(text);
      return found?.status === "completed" && idle() ? found : null;
    });
    assert.notEqual(message.itemType, "commentary", `"${text}" is the answer.`);
    return message;
  };
  const turnTexts = (turnId: string | undefined) =>
    [...window.messages.values()]
      .filter(
        (message) =>
          message.turnId === turnId &&
          (message.itemType === undefined ||
            message.itemType === "agentMessage" ||
            message.itemType === "commentary") &&
          message.text.trim(),
      )
      .map((message) => message.text);

  await send("tool");
  const early = await live("I will look ");
  openGate("tool-text");
  const update = await waitFor("the short update", () => {
    const found = window.find(WORKING_TEXT);
    return found?.itemType === "commentary" ? found : null;
  });
  assert.equal(update.id, early.id, "The text that a person saw becomes the short update.");
  await atGate("tool-end");
  openGate("tool-end");
  const partial = await live("There is ");
  assert.notEqual(partial.id, update.id, "The answer after a tool call is a new message.");
  openGate("tool-answer");
  const answer = await ended("There is one file.");
  assert.equal(answer.id, partial.id, "The live answer and the complete answer are one message.");
  assert.deepEqual(turnTexts(answer.turnId), [WORKING_TEXT, "There is one file."], "Each text shows one time.");
  assertOnlyGrows("tool update", window.texts.get(update.id) ?? []);
  assertOnlyGrows("tool answer", window.texts.get(answer.id) ?? []);
  report.checks.toolUpdate = window.texts.get(update.id) ?? [];
  report.checks.toolAnswer = window.texts.get(answer.id) ?? [];

  await send("retry");
  const cut = await live("The answer is 4");
  openGate("retry");
  const retried = await ended("The answer is 42.");
  assert.equal(retried.id, cut.id, "The second attempt continues in the same message.");
  assertOnlyGrows("retry", window.texts.get(retried.id) ?? []);
  assert.deepEqual(turnTexts(retried.turnId), ["The answer is 42."], "A cut attempt leaves no second copy.");
  report.checks.retry = window.texts.get(retried.id) ?? [];

  await send("rewrite");
  const old = await live("One two three");
  openGate("rewrite");
  const rewritten = await ended("Four five six seven eight.");
  assert.notEqual(rewritten.id, old.id, "A different second attempt is a new message.");
  assert.equal(window.messages.get(old.id)?.itemType, "commentary", "The cut attempt becomes a short update.");
  assert.deepEqual(
    turnTexts(rewritten.turnId),
    ["One two three", "Four five six seven eight."],
    "Each attempt shows one time.",
  );
  assertOnlyGrows("rewrite", window.texts.get(rewritten.id) ?? []);
  report.checks.rewrite = turnTexts(rewritten.turnId);

  await send("shorter");
  const long = await live("Red green blue");
  openGate("shorter");
  const kept = await ended("Red green blue");
  assert.equal(kept.id, long.id, "A shorter second attempt keeps the text that a person saw.");
  assert.deepEqual(turnTexts(kept.turnId), ["Red green blue"], "A shorter second attempt leaves no second copy.");
  report.checks.shorter = turnTexts(kept.turnId);

  await send("background");
  await live("First part second part");
  openGate("background");
  const joined = await ended("First part second part third part.");
  assertOnlyGrows("background", window.texts.get(joined.id) ?? []);
  report.checks.background = window.texts.get(joined.id) ?? [];

  await send("stop");
  const stopped = await live("The long answer starts");
  assert.ok(stopped.turnId, "The live answer has a turn.");
  await runCauseEffect(agents.interrupt(agent.id, stopped.turnId));
  await waitFor("the stopped turn to end", () => idle() && window.messages.get(stopped.id)?.status !== "streaming");
  assert.deepEqual(
    turnTexts(stopped.turnId),
    [WORKING_TEXT, "The long answer starts"],
    "The text that a person saw stays after Stop.",
  );
  report.checks.stop = turnTexts(stopped.turnId);

  const storedTexts = () =>
    database
      .readConversation(agent.id, threadId)
      .messages.filter(
        (message) =>
          message.author === "assistant" && (message.itemType === "agentMessage" || message.itemType === "commentary"),
      )
      .map((message) => ({ id: message.id, itemType: message.itemType, text: message.text }))
      .sort((left, right) => left.id.localeCompare(right.id));
  const beforeImport = storedTexts();
  const session = database.listProviderSessions(threadId).find((item) => item.state === "active");
  const client = clients.at(-1);
  assert.ok(session && client, "The chat has a Claude session.");
  const imported = await runCauseEffect(
    importProviderHistory({
      database,
      readHistory: client.readHistory.bind(client),
      sessionId: session.id,
      provider: "claude",
      externalSessionId: session.externalSessionId,
      agentId: agent.id,
      publicThreadId: threadId,
      findDelivery: (id) => mailbox.deliveryForProviderMessage(agent.id, id),
      findMessageDelivery: (id) => mailbox.deliveryForMessage(id, agent.id),
      quietRoutineDelivery: () => false,
    }),
  );
  assert.ok(imported.turns > 0, "The import reads the turns of the transcript.");
  assert.deepEqual(storedTexts(), beforeImport, "The history import adds no second copy of a live answer.");
  report.checks.historyImport = storedTexts().map((message) => message.text);
  assert.deepEqual(window.vanished, [], "No text that a person saw goes away.");

  await send("marker");
  await atGate("marker");
  openGate("marker");
  await waitFor("the marker turn to end", idle);
  const markerTexts = [...window.texts.values()].flat().filter((text) => text.startsWith("[["));
  assert.ok(!markerTexts.includes("[[no-"), "A part of the no-update marker never shows.");
  report.checks.marker = markerTexts;

  const person = { id: "local", name: "Alex" };
  const askInNewChannel = async (scenario: string) => {
    const channelId = randomUUID();
    await runCauseEffect(
      agents.channels.command(
        {
          type: "save",
          operationId: randomUUID(),
          channelId,
          draft: {
            name: scenario,
            title: "",
            instructions: "",
            members: [{ agentId: agent.id }],
            leadAgentId: agent.id,
          },
        },
        person,
      ),
    );
    await runCauseEffect(
      agents.channels.command(
        {
          type: "send",
          operationId: randomUUID(),
          channelId,
          text: `Please run:${scenario}`,
          recipientAgentId: agent.id,
          replyToMessageId: null,
          attachmentDraftIds: [],
        },
        person,
      ),
    );
    return channelId;
  };
  const channelTexts = (channelId: string) =>
    agents.channels.store
      .messages(channelId)
      .filter((entry) => entry.author.kind === "agent")
      .map((entry) => entry.message.text);
  const channelId = await askInNewChannel("channel");
  await waitFor("the stored part of the channel answer", () =>
    database.connection
      .prepare("SELECT 1 FROM projection_thread_messages WHERE instr(message_json, ?) > 0 LIMIT 1")
      .get('"text":"Channel answer "'),
  );
  const channelBefore = channelTexts(channelId);
  assert.ok(
    channelBefore.every((text) => !text.includes("Channel answer")),
    "The channel does not show a part of the answer.",
  );
  openGate("channel");
  await waitFor("the channel answer", () => channelTexts(channelId).includes("Channel answer is complete."));
  report.checks.channelBefore = channelBefore;
  report.checks.channelAfter = channelTexts(channelId);

  const silentId = await askInNewChannel("silent");
  await waitFor("the second run after a channel turn with no answer", () =>
    channelTexts(silentId).includes("The second run answers."),
  );
  report.checks.silentChannel = channelTexts(silentId);

  const marks: string[] = [];
  let lastCount: number | undefined;
  agents.on("event", (event) => {
    if (event.type === "approval")
      void runCauseEffect(agents.respondToApproval({ requestId: event.approval.requestId, decision: "decline" }));
    if (event.type === "prompt")
      void runCauseEffect(
        agents.respondToPrompt({ requestId: event.requestId, answers: { [event.questions[0]?.id ?? ""]: ["Blue"] } }),
      );
    if (event.type !== "turn-progress") return;
    lastCount = event.steps;
    if (event.ended) marks.push(event.declined ? "declined" : event.failed ? "failed" : "worked");
  });
  await send("steps");
  const counted = await ended("The steps are done.");
  const trace = database
    .readConversation(agent.id, threadId)
    .messages.find((message) => message.turnId === counted.turnId && message.trace)?.trace;
  assert.ok(trace, "The chat keeps the steps of the turn.");
  report.checks.steps = trace.steps
    .filter((step) => step.kind === "tool")
    .map((step) =>
      [
        step.app ? `${step.activity}:${step.app}` : step.activity,
        ...(["failed", "declined", "retried", "failedForGood"] as const).filter((mark) => step[mark]),
      ].join(" "),
    );
  assert.deepEqual(report.checks.steps, [
    "working",
    "running failed declined",
    "running failed",
    "editing failed retried",
    "editing",
    "skill",
    "app:linear",
    "delegating",
  ]);
  assert.deepEqual(marks, ["worked", "declined", "worked", "failed", "worked", "worked", "worked", "worked"]);
  const helpers = database.readConversation(agent.id, threadId).messages.flatMap((message) => message.subagents ?? []);
  assert.ok(
    helpers.some((helper) => helper.title === "Look around" && helper.steps.some((step) => step.kind === "read")),
    "The helper shows its own tool call.",
  );
  assert.equal(lastCount, 8, "A question that is a tool call, and a helper with its own tool call, count one time.");
  assert.equal(trace.stepCount, 8);
  assert.equal(trace.result, "completed");
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.passed) process.exitCode = 1;
}
