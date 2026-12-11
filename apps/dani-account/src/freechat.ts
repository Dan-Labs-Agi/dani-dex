// Hosted free chat for the phone app when the computer is off. Signed-in users only.
// Free open models served by Dan Lab's own endpoint: no Dan Lab model is involved,
// and no upstream vendor or model name ever leaves this worker.

const GATEWAY = "https://api.kilo.ai/api/gateway/chat/completions";
/**
 * The two models a client can pin. `id` is ours and is all a client ever sees;
 * the app already shows these two names. `upstream` stays inside this file: it
 * appears in no response, header, error or log line, so a client cannot tell
 * which vendor answered. `attemptMs` is per model because the deeper one takes
 * its time: measured 34s against 3s for the fast one.
 */
const MODELS = [
  { id: "dani-free", upstream: "nvidia/nemotron-3-ultra-550b-a55b:free", attemptMs: 90_000 },
  { id: "dani-free-fast", upstream: "nvidia/nemotron-3.5-lightning:free", attemptMs: 25_000 },
] as const;
type ModelId = (typeof MODELS)[number]["id"];
const MAX_MESSAGES = 32;
/** Tool results are part of the conversation, so the budget has to hold a few of them. */
const MAX_CHARS = 24_000;
const MAX_TOOLS = 64;
const MAX_TOOLS_CHARS = 32_000;
const MAX_SYSTEM_CHARS = 4_000;
const DEFAULT_SYSTEM = "You are Dani, a helpful assistant. Keep answers clear and short.";

/**
 * A tool call as the client receives it. The id, the name and the arguments
 * are the model's own; nothing here names an upstream.
 */
type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

/** A tool definition in the OpenAI shape, the only shape a client may send. */
type ToolDefinition = { type: "function"; function: { name: string; description?: string; parameters: unknown } };

type Turn =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isChatBody(value: unknown): value is Record<string, unknown> & { messages: unknown[] } {
  return isObject(value) && Array.isArray(value.messages) && value.messages.length > 0;
}

/** The arguments as the wire wants them: a JSON string, never an object. */
function argumentsText(value: unknown): string {
  if (typeof value === "string") return value.trim() ? value : "{}";
  if (value === undefined || value === null) return "{}";
  try {
    return JSON.stringify(value);
  } catch {
    return "{}";
  }
}

/** Tool calls on an assistant turn, or null when the array is not the OpenAI shape. */
function readToolCalls(value: unknown): ToolCall[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const calls: ToolCall[] = [];
  for (const [index, item] of value.entries()) {
    if (!isObject(item)) return null;
    const fn = item.function;
    if (!isObject(fn) || typeof fn.name !== "string" || !fn.name.trim()) return null;
    const id = typeof item.id === "string" && item.id.trim() ? item.id : `call_${index}`;
    calls.push({ id, type: "function", function: { name: fn.name, arguments: argumentsText(fn.arguments) } });
  }
  return calls;
}

function readTurn(value: unknown): Turn | null {
  if (!isObject(value)) return null;
  const role = value.role;
  if (role === "user" || role === "assistant") {
    const content = typeof value.content === "string" ? value.content : "";
    const calls = readToolCalls(value.tool_calls);
    if (calls === null) return null;
    if (!content.trim() && calls.length === 0) return null;
    return calls.length > 0 ? { role, content, tool_calls: calls } : { role, content };
  }
  if (role === "tool") {
    const id = typeof value.tool_call_id === "string" ? value.tool_call_id.trim() : "";
    if (!id) return null;
    const content = typeof value.content === "string" ? value.content : "";
    return { role: "tool", content, tool_call_id: id };
  }
  return null;
}

function turnChars(turn: Turn): number {
  if (turn.role === "tool") return turn.content.length;
  const calls = turn.role === "assistant" ? (turn.tool_calls ?? []) : [];
  return turn.content.length + calls.reduce((total, call) => total + call.function.arguments.length, 0);
}

/**
 * The chat turns to send upstream. A tool loop arrives as an assistant turn
 * carrying its calls followed by one tool message per call, so both have to
 * survive: a tool result with no call in front of it is rejected upstream.
 */
function parseTurns(body: Record<string, unknown>): Turn[] | null {
  if (!isChatBody(body) || body.messages.length > MAX_MESSAGES) return null;
  const turns: Turn[] = [];
  let chars = 0;
  for (const item of body.messages) {
    const turn = readTurn(item);
    if (!turn) return null;
    chars += turnChars(turn);
    turns.push(turn);
  }
  const last = turns[turns.length - 1];
  // A tool result is a question to the model too: answer the call.
  if (last?.role !== "user" && last?.role !== "tool") return null;
  if (chars > MAX_CHARS) return null;
  return turns;
}

/** The client's own system prompt. Only the first one, only when it sends tools. */
function parseSystem(body: Record<string, unknown>): string | null {
  if (!isChatBody(body)) return null;
  const first = body.messages[0];
  if (!isObject(first) || first.role !== "system" || typeof first.content !== "string") return null;
  const text = first.content.trim();
  return text ? text.slice(0, MAX_SYSTEM_CHARS) : null;
}

/** The client's messages, minus the system prompt that parseSystem took. */
function withoutSystem(body: Record<string, unknown>): unknown[] {
  if (!isChatBody(body)) return [];
  const first = body.messages[0];
  return isObject(first) && first.role === "system" ? body.messages.slice(1) : body.messages;
}

/** The tool schemas the model may call, or null when the request carries none. */
function readTools(value: unknown): ToolDefinition[] | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_TOOLS) return "invalid";
  const tools: ToolDefinition[] = [];
  for (const item of value) {
    if (!isObject(item) || item.type !== "function" || !isObject(item.function)) return "invalid";
    const fn = item.function;
    if (typeof fn.name !== "string" || !fn.name.trim()) return "invalid";
    const tool: ToolDefinition = {
      type: "function",
      function: {
        name: fn.name,
        parameters: isObject(fn.parameters) ? fn.parameters : { type: "object", properties: {} },
      },
    };
    if (typeof fn.description === "string" && fn.description.trim()) {
      tools.push({ type: "function", function: { ...tool.function, description: fn.description } });
      continue;
    }
    tools.push(tool);
  }
  try {
    if (JSON.stringify(tools).length > MAX_TOOLS_CHARS) return "invalid";
  } catch {
    return "invalid";
  }
  return tools;
}

/** `auto`, `none`, `required`, or one named function. Anything else is refused. */
function readToolChoice(value: unknown): unknown | "invalid" {
  if (value === undefined || value === null) return undefined;
  if (value === "auto" || value === "none" || value === "required") return value;
  if (isObject(value) && value.type === "function" && isObject(value.function)) {
    const name = value.function.name;
    if (typeof name === "string" && name.trim()) return { type: "function", function: { name } };
  }
  return "invalid";
}

/** The model a request asked for, or null when it left the choice to us. */
function pinnedModel(body: unknown): ModelId | "invalid" | null {
  if (!isObject(body) || body.model === undefined || body.model === null) return null;
  const found = MODELS.find((model) => model.id === body.model);
  return found ? found.id : "invalid";
}

/** The models to try, in order: only the pinned one, or both when unpinned. */
function modelOrder(pinned: ModelId | null): readonly (typeof MODELS)[number][] {
  if (pinned) return MODELS.filter((model) => model.id === pinned);
  return MODELS;
}

/**
 * What the upstream answered: its text, and the tool calls it asked for. A
 * model that calls a tool often writes nothing else, so text may be empty.
 */
function replyOf(data: unknown): { text: string; toolCalls: ToolCall[] } | null {
  if (!isObject(data) || !Array.isArray(data.choices)) return null;
  const first = data.choices[0];
  if (!isObject(first) || !isObject(first.message)) return null;
  const message = first.message;
  const text = typeof message.content === "string" ? message.content.trim() : "";
  const toolCalls = readToolCalls(message.tool_calls);
  if (!toolCalls) return null;
  if (!text && toolCalls.length === 0) return null;
  return { text, toolCalls };
}

export async function freeChat(
  req: Request,
  json: (value: unknown, status?: number) => Response,
  apiError: (status: number, code: string, message: string) => Response,
): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "invalid_body", "Send a JSON body.");
  }
  if (!isObject(body)) return apiError(400, "invalid_body", "Send a JSON body.");
  const tools = readTools(body.tools);
  if (tools === "invalid") {
    return apiError(400, "invalid_tools", "Send up to 64 tools as {type:\"function\",function:{name,parameters}}.");
  }
  const toolChoice = readToolChoice(body.tool_choice);
  if (toolChoice === "invalid") {
    return apiError(400, "invalid_tool_choice", "Send auto, none, required, or one function to call.");
  }
  const messages = { ...body, messages: withoutSystem(body) };
  const turns = parseTurns(messages);
  if (!turns) return apiError(400, "invalid_messages", "Send up to 32 short chat turns that end with a user message.");
  const pinned = pinnedModel(body);
  if (pinned === "invalid") {
    return apiError(400, "invalid_model", `Pick a model: ${MODELS.map((model) => model.id).join(" or ")}.`);
  }
  // A route that carries tools speaks for the agent that sent them, so its own
  // system prompt goes instead of ours. Without tools, the house prompt stands.
  const system = tools ? (parseSystem(body) ?? DEFAULT_SYSTEM) : DEFAULT_SYSTEM;
  for (const model of modelOrder(pinned)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), model.attemptMs);
    try {
      const payload: Record<string, unknown> = {
        model: model.upstream,
        stream: false,
        max_tokens: 1024,
        messages: [{ role: "system", content: system }, ...turns],
      };
      if (tools) {
        payload.tools = tools;
        if (toolChoice !== undefined) payload.tool_choice = toolChoice;
      }
      const response = await fetch(GATEWAY, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const reply = replyOf(await response.json());
      if (!reply) continue;
      // Our own identifier only: the client is never told which vendor answered.
      if (reply.toolCalls.length > 0) {
        return json({ text: reply.text, model: model.id, finish_reason: "tool_calls", tool_calls: reply.toolCalls });
      }
      if (reply.text) return json({ text: reply.text, model: model.id });
    } catch {
      // Try the next free model.
    } finally {
      clearTimeout(timer);
    }
  }
  return apiError(503, "free_chat_busy", "Free chat is busy right now. Try again in a minute.");
}
