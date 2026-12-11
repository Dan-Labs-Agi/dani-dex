import { createServer, type Server } from "node:http";
import { createOpenBotLogger } from "@openbot/logging";

const logger = createOpenBotLogger("dani-hosted-proxy");

/**
 * The hosted Dan Lab free-chat endpoint. It takes `{ messages }` and answers
 * `{ text }`, and it needs the signed-in account's session token, so the app's
 * model routes cannot point at it directly: a route has to speak OpenAI chat
 * completions. This module is that translation, on the loopback interface,
 * next to the app.
 */
const HOSTED_FREE_CHAT_URL = "https://auth.dani.danlab.dev/v1/free-chat";
const HOSTED_PROXY_PORT = 4191;

/** The router entry: the endpoint picks which free model answers. */
const ROUTER_MODEL_ID = "dani-auto";

/** The models the app offers on this route. */
const HOSTED_FREE_MODELS = [
  { id: ROUTER_MODEL_ID, name: "Dani Auto" },
  { id: "dani-free", name: "Dani Free" },
  { id: "dani-free-fast", name: "Dani Free Fast" },
] as const;

/** What the hosted endpoint accepts: short turns, the last one from the user. */
const MAX_TURNS = 20;
const MAX_TURN_CHARS = 4_000;
const MAX_TOTAL_CHARS = 8_000;
/** The same caps the endpoint applies to a schema, so a route cannot out-send it. */
const MAX_TOOLS = 64;
const MAX_TOOLS_CHARS = 32_000;
/**
 * The endpoint's deeper model measured 10s to 35s against 2s to 3s for the
 * fast one, so the wait here has to sit above the slow end or the default
 * entry looks broken on a slow day.
 */
const ATTEMPT_MS = 90_000;

/** A tool call on the wire: the model's own id, name and JSON arguments. */
export interface HostedToolCall {
  readonly id: string;
  readonly type: "function";
  readonly function: { readonly name: string; readonly arguments: string };
}

/**
 * One turn the endpoint will accept. A tool loop is a user turn, an assistant
 * turn carrying the calls it made, one `tool` turn per call with the result,
 * then the user's next turn, so all three shapes travel.
 */
export type HostedTurn =
  | { readonly role: "user"; readonly content: string }
  | { readonly role: "assistant"; readonly content: string; readonly tool_calls?: readonly HostedToolCall[] }
  | { readonly role: "tool"; readonly content: string; readonly tool_call_id: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      const text = isRecord(part) ? part.text : undefined;
      return typeof text === "string" ? text : "";
    })
    .join(" ")
    .trim();
}

function argumentsText(value: unknown): string {
  if (typeof value === "string") return value.trim() ? value : "{}";
  if (value === undefined || value === null) return "{}";
  try {
    return JSON.stringify(value);
  } catch {
    return "{}";
  }
}

/** The tool calls on an assistant turn, or null when the array is not the OpenAI shape. */
export function hostedToolCalls(value: unknown): HostedToolCall[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const calls: HostedToolCall[] = [];
  for (const [index, item] of value.entries()) {
    if (!isRecord(item) || !isRecord(item.function)) return null;
    const name = item.function.name;
    if (typeof name !== "string" || !name.trim()) return null;
    const id = typeof item.id === "string" && item.id.trim() ? item.id : `call_${index}`;
    calls.push({ id, type: "function", function: { name, arguments: argumentsText(item.function.arguments) } });
  }
  return calls;
}

function trim(text: string): string {
  return text.length > MAX_TURN_CHARS ? text.slice(0, MAX_TURN_CHARS) : text;
}

/** One message from the app's route as a turn the endpoint accepts, or null. */
function turnOf(message: unknown): HostedTurn | null {
  if (!isRecord(message)) return null;
  const role = typeof message.role === "string" ? message.role : "user";
  if (role === "tool") {
    const toolCallId = typeof message.tool_call_id === "string" ? message.tool_call_id.trim() : "";
    if (!toolCallId) return null;
    return { role: "tool", content: trim(textOf(message.content)), tool_call_id: toolCallId };
  }
  if (role !== "user" && role !== "assistant") return null;
  const content = trim(textOf(message.content));
  const calls = hostedToolCalls(message.tool_calls);
  if (calls === null) return null;
  if (!content && calls.length === 0) return null;
  return calls.length > 0 ? { role, content, tool_calls: calls } : { role, content };
}

function turnChars(turn: HostedTurn): number {
  if (turn.role === "tool") return turn.content.length;
  const calls = turn.role === "assistant" ? (turn.tool_calls ?? []) : [];
  return turn.content.length + calls.reduce((total, call) => total + call.function.arguments.length, 0);
}

/**
 * The chat turns the hosted endpoint will accept. Its system prompt already
 * says who it is, so a route's own system prompt is dropped rather than
 * counted against the character budget, and only the tail of a long
 * conversation is sent. A tool result is sent with the assistant turn that
 * asked for it, because a result with no call in front of it is refused.
 */
export function hostedFreeChatTurns(messages: unknown): HostedTurn[] {
  if (!Array.isArray(messages)) return [];
  const turns: HostedTurn[] = [];
  for (const message of messages) {
    const turn = turnOf(message);
    if (turn) turns.push(turn);
  }
  let start = turns.length;
  let chars = 0;
  while (start > 0 && turns.length - start < MAX_TURNS) {
    const turn = turns[start - 1];
    if (!turn) break;
    const size = turnChars(turn);
    if (chars + size > MAX_TOTAL_CHARS) break;
    chars += size;
    start -= 1;
  }
  // A window that opens on a tool result has to take the assistant turn that
  // carried its calls as well, or the endpoint sees an answer to no question.
  while (start > 0 && turns[start]?.role === "tool") start -= 1;
  const tail = turns.slice(start);
  while (tail.length > 0) {
    const last = tail[tail.length - 1];
    if (last?.role === "user" || last?.role === "tool") break;
    tail.pop();
  }
  return tail;
}

/**
 * The app route's own system prompt. The endpoint keeps its house prompt
 * unless the route carries tools, in which case the agent's instructions are
 * the ones that matter: a tool loop has no idea it is an agent without them.
 */
export function hostedSystemPrompt(messages: unknown): string | null {
  if (!Array.isArray(messages)) return null;
  for (const message of messages) {
    if (!isRecord(message) || message.role !== "system") continue;
    const text = textOf(message.content);
    return text ? trim(text) : null;
  }
  return null;
}

/** The tool schemas a route sends, or null when it sends none or an unusable set. */
export function hostedTools(value: unknown): readonly unknown[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_TOOLS) return null;
  for (const item of value) {
    if (!isRecord(item) || !isRecord(item.function)) return null;
    const name = item.function.name;
    if (typeof name !== "string" || !name.trim()) return null;
  }
  try {
    return JSON.stringify(value).length > MAX_TOOLS_CHARS ? null : value;
  } catch {
    return null;
  }
}

/** `auto`, `none`, `required`, or one named function. Anything else is dropped. */
export function hostedToolChoice(value: unknown): unknown {
  if (value === "auto" || value === "none" || value === "required") return value;
  if (isRecord(value) && value.type === "function" && isRecord(value.function)) {
    const name = value.function.name;
    if (typeof name === "string" && name.trim()) return { type: "function", function: { name } };
  }
  return undefined;
}

export interface HostedFreeChatOptions {
  /** The signed-in account's session token, read per request. */
  readonly token: () => string | null;
  /**
   * The model the app's route asked for. The hosted endpoint pins the model
   * that answers, so the two entries in the picker are two models rather than
   * one route under two names. Ours, never an upstream name.
   */
  readonly model?: string;
  readonly url?: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}

export interface HostedFreeChatRequest {
  /** The tool schemas the route's harness sent. Omitted when it sent none. */
  readonly tools?: readonly unknown[];
  readonly toolChoice?: unknown;
  /** The route's own system prompt, sent only with tools. */
  readonly system?: string | null;
}

export type HostedFreeChatResult =
  | { readonly text: string; readonly toolCalls?: readonly HostedToolCall[] }
  | { readonly signedOut: true }
  | { readonly busy: true };

/**
 * Ask the hosted endpoint one question and return its text, or null when the
 * account is signed out or the endpoint cannot answer. Model names never leave
 * this function, and neither do tool schemas: they are the route's, sent on
 * unchanged so the model can call them.
 */
export async function askHostedFreeChat(
  messages: unknown,
  options: HostedFreeChatOptions & HostedFreeChatRequest = { token: () => null },
): Promise<HostedFreeChatResult> {
  const token = options.token();
  if (!token) return { signedOut: true };
  const turns = hostedFreeChatTurns(messages);
  if (turns.length === 0) return { busy: true };
  const tools = options.tools && options.tools.length > 0 ? options.tools : null;
  // A route that carries tools speaks for its agent, so its own system prompt
  // goes with them. Without tools the endpoint's house prompt stands.
  const system = tools ? (options.system ?? hostedSystemPrompt(messages)) : null;
  const toolChoice = tools ? hostedToolChoice(options.toolChoice) : undefined;
  const body: Record<string, unknown> = {
    messages: system ? [{ role: "system", content: system }, ...turns] : turns,
  };
  if (options.model) body.model = options.model;
  if (tools) {
    body.tools = tools;
    if (toolChoice !== undefined) body.tool_choice = toolChoice;
  }
  const send = options.fetchImpl ?? fetch;
  try {
    const response = await send(options.url ?? HOSTED_FREE_CHAT_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? ATTEMPT_MS),
    });
    if (!response.ok) {
      logger.warn("The hosted free chat did not answer.", { status: response.status });
      return { busy: true };
    }
    const answer: unknown = await response.json();
    const calls = isRecord(answer) ? hostedToolCalls(answer.tool_calls) : [];
    if (calls && calls.length > 0) {
      const text = isRecord(answer) && typeof answer.text === "string" ? answer.text.trim() : "";
      return { text, toolCalls: calls };
    }
    const text = isRecord(answer) ? answer.text : undefined;
    return typeof text === "string" && text.trim() ? { text: text.trim() } : { busy: true };
  } catch (error) {
    logger.warn("The hosted free chat could not be reached.", { error: String(error) });
    return { busy: true };
  }
}

export interface DaniHostedProxy {
  readonly baseUrl: string;
  close: () => Promise<void>;
}

function readBody(request: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

/**
 * Serve the app's model route on loopback: GET /v1/models lists the three free
 * models, POST /v1/chat/completions answers through the hosted endpoint.
 * A request that carries tools gets them sent on, and a call comes back as the
 * OpenAI `tool_calls` message its harness is waiting for.
 */
export async function startDaniHostedProxy(
  options: HostedFreeChatOptions & { readonly port?: number },
): Promise<DaniHostedProxy | null> {
  const server: Server = createServer((request, response) => {
    const url = (request.url ?? "").split("?")[0];
    const reply = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    if (request.method === "GET" && (url === "/v1/models" || url === "/models")) {
      reply(200, {
        object: "list",
        data: HOSTED_FREE_MODELS.map((model) => ({ id: model.id, object: "model", owned_by: "dani" })),
      });
      return;
    }
    if (request.method !== "POST" || (url !== "/v1/chat/completions" && url !== "/chat/completions")) {
      reply(404, { error: { message: "Not found." } });
      return;
    }
    void (async () => {
      let body: unknown;
      try {
        body = JSON.parse(await readBody(request));
      } catch {
        reply(400, { error: { message: "Send a JSON body." } });
        return;
      }
      const record = isRecord(body) ? body : {};
      const asked = typeof record.model === "string" ? record.model : undefined;
      // Only a pinned model is passed on: the router entry leaves the choice to
      // the endpoint, and an unknown id is answered by the endpoint's own pick.
      const pinned =
        asked !== undefined && asked !== ROUTER_MODEL_ID && HOSTED_FREE_MODELS.some((model) => model.id === asked)
          ? asked
          : undefined;
      const tools = hostedTools(record.tools);
      if (record.tools !== undefined && tools === null) {
        reply(400, { error: { message: "Send up to 64 tools as {type:function,function:{name,parameters}}." } });
        return;
      }
      const result = await askHostedFreeChat(record.messages, {
        ...options,
        ...(pinned ? { model: pinned } : {}),
        ...(tools ? { tools, system: hostedSystemPrompt(record.messages), toolChoice: record.tool_choice } : {}),
      });
      if ("signedOut" in result) {
        reply(401, { error: { message: "Sign in to dani-dex to use this model." } });
        return;
      }
      if ("busy" in result) {
        reply(503, { error: { message: "Free chat is busy right now. Try again in a minute." } });
        return;
      }
      const model = pinned ?? ROUTER_MODEL_ID;
      const created = Math.floor(Date.now() / 1000);
      const id = `chatcmpl-${Date.now()}`;
      const toolCalls = result.toolCalls ?? [];
      const finish = toolCalls.length > 0 ? "tool_calls" : "stop";
      const text = result.text.trim();
      if (record.stream === true) {
        response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        const chunk = (delta: unknown, finishReason: string | null) =>
          response.write(
            `data: ${JSON.stringify({
              id,
              object: "chat.completion.chunk",
              created,
              model,
              choices: [{ index: 0, delta, finish_reason: finishReason }],
            })}\n\n`,
          );
        if (toolCalls.length > 0) {
          chunk({ role: "assistant", content: text || null }, null);
          toolCalls.forEach((call, index) => {
            chunk(
              {
                tool_calls: [
                  { index, id: call.id, type: "function", function: { name: call.function.name, arguments: call.function.arguments } },
                ],
              },
              null,
            );
          });
        } else {
          chunk({ role: "assistant", content: text }, null);
        }
        chunk({}, finish);
        response.write("data: [DONE]\n\n");
        response.end();
        return;
      }
      reply(200, {
        id,
        object: "chat.completion",
        created,
        model,
        choices: [
          {
            index: 0,
            message:
              toolCalls.length > 0
                ? { role: "assistant", content: text || null, tool_calls: toolCalls }
                : { role: "assistant", content: text },
            finish_reason: finish,
          },
        ],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      });
    })();
  });
  const port = options.port ?? HOSTED_PROXY_PORT;
  const listening = await new Promise<boolean>((resolve) => {
    server.once("error", (error) => {
      logger.warn("The hosted free chat route could not take its port.", { port, error: String(error) });
      resolve(false);
    });
    server.listen(port, "127.0.0.1", () => resolve(true));
  });
  if (!listening) return null;
  const address = server.address();
  const boundPort = typeof address === "object" && address !== null ? address.port : port;
  return {
    baseUrl: `http://127.0.0.1:${boundPort}/v1`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
