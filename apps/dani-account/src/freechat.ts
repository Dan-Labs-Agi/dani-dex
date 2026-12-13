import { WORKER_CHAIN_MS } from "@openbot/contracts/dani-turn-budget";
import type { DynamicRecord } from "@openbot/contracts/runtime-values";

// Hosted free chat for the phone app when the computer is off. Signed-in users only.
// Uses free models only. Model names never leave the worker.

const GATEWAY = "https://api.kilo.ai/api/gateway/chat/completions";
/**
 * Two models, not four. The fast one answers in two to three seconds and the deep one is the one that needs 35,
 * and the whole chain has to finish inside the proxy's wait: four models at 25 seconds each never fit, which is
 * how a turn ended at 120 seconds with nothing to show for it. The deep model keeps the first attempt because
 * it is the better answer; the fast one takes whatever time is left.
 */
const MODELS = ["nvidia/nemotron-3-ultra-550b-a55b:free", "nvidia/nemotron-3.5-lightning:free"] as const;
/**
 * The ids a client may pin, mapped onto the two models above. The proxy translates its picker ids into these
 * before a request arrives, so a pinned turn reaches the model the picker named instead of whichever answers
 * first. An id that is not here is ignored, which is how this worker has always treated the field.
 */
const MODEL_ALIASES: Record<string, string> = {
  "dani-auto": MODELS[0],
  "dani-free": MODELS[0],
  "dani-free-fast": MODELS[1],
  [MODELS[0]]: MODELS[0],
  [MODELS[1]]: MODELS[1],
};
const MAX_MESSAGES = 32;
/** Tool results are part of the conversation, so the budget has to hold a few of them. */
const MAX_CHARS = 24_000;
const MAX_IMAGE_URL_CHARS = 24 * 1024 * 1024;
const MAX_TOOLS = 100;
const MAX_TOOLS_CHARS = 32_000;
const MAX_SYSTEM_CHARS = 4_000;
/**
 * The fast model reasons before it answers, and its reasoning counts against this budget: at 1024 a long answer
 * spent every token thinking and came back empty with finish_reason "length", so Model 1 fell through to the slow
 * model or to busy. 8192 measured a full answer in 38s, inside the chain's wait.
 */
const MAX_COMPLETION_TOKENS = 8_192;
const DEFAULT_SYSTEM = "You are Dani, a helpful assistant. Keep answers clear and short.";

/** A tool call as the client receives it: the model's own id, name and arguments. */
type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

/** A tool definition in the OpenAI shape, the only shape a client may send. */
type ToolDefinition = { type: "function"; function: { name: string; description?: string; parameters: unknown } };
type ToolChoice = "auto" | "none" | "required" | { type: "function"; function: { name: string } };

interface GatewayChatPayload {
  model: string;
  stream: false;
  max_tokens: number;
  messages: ({ role: "system"; content: string } | Turn)[];
  tools?: ToolDefinition[];
  tool_choice?: ToolChoice;
}

type ImagePart = { type: "image_url"; image_url: { url: string } };
type ContentPart = { type: "text"; text: string } | ImagePart;
type Content = string | ContentPart[];

type Turn =
  | { role: "user"; content: Content; tool_calls?: ToolCall[] }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; content: Content; tool_call_id: string };
type ModelTurn = Exclude<Turn, { role: "tool" }> | { role: "tool"; content: string; tool_call_id: string };

function isObject(value: unknown): value is DynamicRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isChatBody(value: unknown): value is DynamicRecord & { messages: unknown[] } {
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

function readContent(value: unknown): Content | null {
  if (!Array.isArray(value)) return typeof value === "string" ? value : "";
  const parts: ContentPart[] = [];
  for (const part of value) {
    if (!isObject(part)) return null;
    if (part.type === "text" && typeof part.text === "string") {
      if (part.text.trim()) parts.push({ type: "text", text: part.text });
      continue;
    }
    if (part.type !== "image_url" || !isObject(part.image_url)) return null;
    const url = part.image_url.url;
    if (
      typeof url !== "string" ||
      url.length > MAX_IMAGE_URL_CHARS ||
      !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/u.test(url)
    ) {
      return null;
    }
    parts.push({ type: "image_url", image_url: { url } });
  }
  return parts.length > 0 ? parts : "";
}

function readTurn(value: unknown): Turn | null {
  if (!isObject(value)) return null;
  const role = value.role;
  if (role === "user" || role === "assistant") {
    const calls = readToolCalls(value.tool_calls);
    if (calls === null) return null;
    if (role === "user") {
      const content = readContent(value.content);
      if (content === null || (typeof content === "string" && !content.trim() && calls.length === 0)) return null;
      return calls.length > 0 ? { role, content, tool_calls: calls } : { role, content };
    }
    const content = typeof value.content === "string" ? value.content : "";
    if (!content.trim() && calls.length === 0) return null;
    return calls.length > 0 ? { role, content, tool_calls: calls } : { role, content };
  }
  if (role === "tool") {
    const id = typeof value.tool_call_id === "string" ? value.tool_call_id.trim() : "";
    if (!id) return null;
    const content = readContent(value.content);
    return content === null ? null : { role: "tool", content, tool_call_id: id };
  }
  return null;
}

/**
 * The chat turns to send upstream. A tool loop arrives as an assistant turn carrying its calls followed by one
 * tool message per call, so both have to survive: a tool result with no call in front of it is rejected upstream.
 */
function parseTurns(body: unknown): Turn[] | null {
  if (!isChatBody(body) || body.messages.length > MAX_MESSAGES) return null;
  const turns: Turn[] = [];
  let chars = 0;
  let imageUrlChars = 0;
  for (const item of body.messages) {
    const turn = readTurn(item);
    if (!turn) return null;
    if (typeof turn.content === "string") {
      chars += turn.content.length;
    } else {
      for (const part of turn.content) {
        if (part.type === "text") chars += part.text.length;
        else imageUrlChars += part.image_url.url.length;
      }
    }
    if (turn.role === "assistant") {
      for (const call of turn.tool_calls ?? []) chars += call.function.arguments.length;
    }
    if (chars > MAX_CHARS || imageUrlChars > MAX_IMAGE_URL_CHARS) return null;
    turns.push(turn);
  }
  const last = turns[turns.length - 1];
  // A tool result is a question to the model too: answer the call.
  if (last?.role !== "user" && last?.role !== "tool") return null;
  return turns;
}

function modelTurns(turns: readonly Turn[]): ModelTurn[] {
  const result: ModelTurn[] = [];
  let toolImages: ImagePart[] = [];
  for (const turn of turns) {
    if (turn.role !== "tool") {
      if (toolImages.length > 0) result.push({ role: "user", content: toolImages });
      toolImages = [];
      result.push(turn);
      continue;
    }
    if (typeof turn.content === "string") {
      result.push({ ...turn, content: turn.content });
      continue;
    }
    const text: string[] = [];
    for (const part of turn.content) {
      if (part.type === "text") text.push(part.text);
      else toolImages.push(part);
    }
    result.push({ ...turn, content: text.join(" ") });
  }
  if (toolImages.length > 0) result.push({ role: "user", content: toolImages });
  return result;
}

/** The client's own system prompt. Only the first one, and only when it sends tools. */
function parseSystem(body: DynamicRecord): string | null {
  if (!isChatBody(body)) return null;
  const first = body.messages[0];
  if (!isObject(first) || first.role !== "system" || typeof first.content !== "string") return null;
  const text = first.content.trim();
  return text ? text.slice(0, MAX_SYSTEM_CHARS) : null;
}

/** The client's messages, minus the system prompt that parseSystem took. */
function withoutSystem(body: DynamicRecord): unknown[] {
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
function readToolChoice(value: unknown): ToolChoice | undefined | "invalid" {
  if (value === undefined || value === null) return undefined;
  if (value === "auto" || value === "none" || value === "required") return value;
  if (isObject(value) && value.type === "function" && isObject(value.function)) {
    const name = value.function.name;
    if (typeof name === "string" && name.trim()) return { type: "function", function: { name } };
  }
  return "invalid";
}

/** The models to try, in order: the pinned one first, then the rest. */
function modelOrder(body: DynamicRecord): readonly string[] {
  const asked = typeof body.model === "string" ? body.model : undefined;
  const pinned = asked === undefined ? undefined : MODEL_ALIASES[asked];
  if (pinned === undefined) return MODELS;
  return [pinned, ...MODELS.filter((model) => model !== pinned)];
}

/**
 * What the upstream answered: its text, and the tool calls it asked for. A model that calls a tool often writes
 * nothing else, so text may be empty.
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
    return apiError(400, "invalid_tools", 'Send up to 100 tools as {type:"function",function:{name,parameters}}.');
  }
  const toolChoice = readToolChoice(body.tool_choice);
  if (toolChoice === "invalid") {
    return apiError(400, "invalid_tool_choice", "Send auto, none, required, or one function to call.");
  }
  const turns = parseTurns({ ...body, messages: withoutSystem(body) });
  if (!turns) return apiError(400, "invalid_messages", "Send up to 32 short chat turns that end with a user message.");
  // A route that carries tools speaks for the agent that sent them, so its own system prompt goes instead of
  // ours. Without tools, the house prompt stands.
  const system = tools ? (parseSystem(body) ?? DEFAULT_SYSTEM) : DEFAULT_SYSTEM;
  const messages: GatewayChatPayload["messages"] = [{ role: "system", content: system }, ...modelTurns(turns)];
  const deadline = Date.now() + WORKER_CHAIN_MS;
  for (const model of modelOrder(body)) {
    const remaining = deadline - Date.now();
    if (remaining < 1_000) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    try {
      const payload: GatewayChatPayload = {
        model,
        stream: false,
        max_tokens: MAX_COMPLETION_TOKENS,
        messages,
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
      if (reply.toolCalls.length > 0) {
        return json({ text: reply.text, finish_reason: "tool_calls", tool_calls: reply.toolCalls });
      }
      if (reply.text) return json({ text: reply.text });
    } catch {
      // Try the next free model.
    } finally {
      clearTimeout(timer);
    }
  }
  return apiError(503, "free_chat_busy", "Free chat is busy right now. Try again in a minute.");
}
