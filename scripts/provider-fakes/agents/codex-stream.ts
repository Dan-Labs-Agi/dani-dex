import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

if (process.argv.includes("--version")) {
  process.stdout.write("codex-cli 0.160.1\n");
  process.exit(0);
}

interface Step {
  say?: string;
  startPhase?: string;
  phase?: string;
  tool?: string;
  plan?: string | { step: string; status: string }[];
  gate?: string;
  status?: "interrupted" | "failed";
  steer?: "read" | "unread";
  item?: JsonObject;
  ms?: number;
  end?: JsonObject;
  denied?: JsonObject;
  ask?: { method: string; params: JsonObject };
  fail?: string;
}

type JsonValue = string | number | boolean | null | undefined | JsonValue[] | JsonObject;
interface JsonObject {
  [name: string]: JsonValue;
}

interface CodexRequest {
  id?: number | string;
  method?: string;
  params?: { threadId?: string; turnId?: string; expectedTurnId?: string; input?: JsonValue };
  result?: { decision?: string; action?: string };
}

const PIECE_MS = 12;
const TOOL_MS = 200;
const GATE_MS = 10;
const config = {
  config: { mcp_servers: {} },
  layers: [
    {
      name: { type: "user", file: "/fake/.codex/config.toml", profile: null },
      version: "1",
      config: { mcp_servers: {} },
    },
  ],
};
const write = (message: JsonObject) => process.stdout.write(`${JSON.stringify(message)}\n`);
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const waiting = new Map<number | string, (result: CodexRequest["result"]) => void>();
const steers = new Map<string | undefined, ReturnType<typeof Promise.withResolvers<JsonValue>>>();
let threads = 0;
let turns = 0;

function ask(method: string, params: JsonObject): Promise<CodexRequest["result"]> {
  const id = `ask-${waiting.size + 1}-${Date.now()}`;
  write({ id, method, params });
  return new Promise((answered) => waiting.set(id, answered));
}

async function runTurn(threadId: string | undefined, turnId: string): Promise<void> {
  const steps: Step[] = JSON.parse(readFileSync(process.env.FAKE_STEPS_FILE ?? "", "utf8"));
  const notify = (method: string, params: JsonObject) => write({ method, params: { threadId, turnId, ...params } });
  const steer = Promise.withResolvers<JsonValue>();
  steers.set(turnId, steer);
  for (const [index, step] of steps.entries()) {
    const id = `msg_${turns.toString(16)}${index.toString(16).padStart(4, "0")}`;
    if (step.say) {
      const item = { type: "agentMessage", id };
      notify("item/started", { item: { ...item, text: "", phase: step.startPhase } });
      for (const delta of step.say.match(/[\s\S]{1,7}/gu) ?? []) {
        notify("item/agentMessage/delta", { itemId: id, delta });
        await pause(PIECE_MS);
      }
      notify("item/completed", { item: { ...item, text: step.say, phase: step.phase } });
    }
    if (step.steer) {
      const item = { type: "userMessage", id: `steer-${id}`, content: await steer.promise };
      if (step.steer === "read") {
        notify("item/started", { item });
        notify("item/completed", { item });
      }
    }
    if (step.plan) {
      const plan = typeof step.plan === "string" ? [{ step: step.plan, status: "completed" }] : step.plan;
      notify("turn/plan/updated", { plan });
    }
    while (step.gate && !existsSync(step.gate)) await pause(GATE_MS);
    if (step.tool) {
      const item = { type: "commandExecution", id: `command-${id}`, command: step.tool, cwd: "/tmp" };
      notify("item/started", { item: { ...item, status: "inProgress" } });
      await pause(TOOL_MS);
      notify("item/completed", { item: { ...item, status: "completed", exitCode: 0 } });
    }
    const itemId = `step-${id}`;
    if (step.item) notify("item/started", { item: { ...step.item, id: itemId, status: "inProgress" } });
    await pause(step.ms ?? PIECE_MS);
    const answer = step.ask && (await ask(step.ask.method, { threadId, turnId, itemId, ...step.ask.params }));
    if (step.item) {
      const end = (answer?.decision ?? answer?.action) === "decline" ? step.denied : step.end;
      notify("item/completed", { item: { ...step.item, id: itemId, status: "completed", ...end } });
    }
    if (step.fail) {
      const error = { message: step.fail };
      notify("error", { error, willRetry: false });
      write({ method: "turn/completed", params: { threadId, turn: { id: turnId, status: "failed", error } } });
      return;
    }
  }
  const status = steps.findLast((step) => step.status)?.status ?? "completed";
  write({ method: "turn/completed", params: { threadId, turn: { id: turnId, status } } });
}

function result(request: CodexRequest): JsonObject {
  switch (request.method) {
    case "account/read":
      return { account: { type: "chatgpt", email: "codex@example.com" } };
    case "account/rateLimits/read":
      return {
        rateLimits: { limitId: "codex", primary: null, secondary: null },
        rateLimitsByLimitId: null,
      };
    case "model/list":
      return {
        data: [
          {
            model: process.env.FAKE_MODEL,
            displayName: "Fake model",
            supportedReasoningEfforts: [{ reasoningEffort: "low" }],
            defaultReasoningEffort: "low",
          },
        ],
      };
    case "plugin/list":
      return { marketplaces: [] };
    case "config/read":
      return config;
    case "thread/start":
      threads += 1;
      return { thread: { id: `thread-${process.pid}-${threads}`, turns: [] } };
    case "thread/read":
    case "thread/resume":
      return { thread: { id: request.params?.threadId, turns: [] } };
    case "thread/turns/list":
    case "thread/items/list":
    case "thread/backgroundTerminals/list":
      return { data: [], nextCursor: null };
    default:
      return {};
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const request: CodexRequest = JSON.parse(line);
  if (request.id === undefined) return;
  if (!request.method) {
    waiting.get(request.id)?.(request.result);
    waiting.delete(request.id);
    return;
  }
  if (request.method === "turn/steer") steers.get(request.params?.expectedTurnId)?.resolve(request.params?.input);
  if (request.method !== "turn/start") return void write({ id: request.id, result: result(request) });
  turns += 1;
  const threadId = request.params?.threadId;
  const turnId = `turn-${process.pid}-${turns}`;
  write({ id: request.id, result: { turn: { id: turnId, status: "inProgress", items: [] } } });
  write({ method: "turn/started", params: { threadId, turn: { id: turnId } } });
  void runTurn(threadId, turnId);
});
