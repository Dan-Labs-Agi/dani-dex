import { createServer, type Server } from "node:http";
import { HOSTED_ATTEMPT_MS } from "@openbot/contracts/dani-turn-budget";
import type { DynamicRecord } from "@openbot/contracts/runtime-values";
import { createOpenBotLogger } from "@openbot/logging";
import { freeRouteCloudUrl } from "../free-route-endpoint";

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
/**
 * Ports earlier builds declared or probed. A saved endpoint or a chat's frozen policy can still name one of
 * them, and a chat with gateway history cannot be deleted, so the same handler answers on those too.
 */
const LEGACY_PROXY_PORTS = [4187, 4190] as const;
/** Dani Two: the keyed cloud pool behind the same signed-in account, one address with the endpoint. */
const hostedCloudUrl = (): string => freeRouteCloudUrl();

/** The router entry: the endpoint picks which free model answers. */
const ROUTER_MODEL_ID = "dani-auto";

/** The models the app offers on this route. */
const HOSTED_FREE_MODELS = [
  { id: ROUTER_MODEL_ID, name: "Dani Auto" },
  // The id the app stores for Model 1. A harness that lists this endpoint has to see it, or the app's own
  // model is missing from the catalog and the turn gets handed to another provider.
  { id: "dani-free-auto", name: "Dani One" },
  { id: "dani-free", name: "Dani Free" },
  { id: "dani-free-fast", name: "Dani Free Fast" },
  { id: "dani-auto-cloud", name: "Dani Two" },
] as const;

/** Answers the harness's context-length probe, so it uses this instead of defaulting and logging probe-down. */
const MODEL_CONTEXT_LENGTH = 128_000;

/** The app's Dani Two endpoint carries this header to ask the proxy for the keyed cloud pool. */
const CLOUD_SOURCE_HEADER = "x-dani-free-source-freeai";

/**
 * The ids the hosted endpoint actually serves, measured against it with a signed-in session on 11 December:
 * dani-free-fast answered in 2.44s and 2.40s, dani-auto in 45.4s, 32.4s and 38.5s, dani-free in 28s, while
 * dani-free-auto was refused with a 400 and dani-two answered with dani-auto's body. The picker's ids are ours;
 * these are the endpoint's. The proxy is the one place that knows both vocabularies.
 */
const UPSTREAM_MODEL_IDS: Record<string, string> = {
  // Model 1: the fast row, and the default one, because a 2.4s answer is the difference between a demo that
  // looks broken and one that looks fast.
  "dani-free-auto": "dani-free-fast",
  // Model 2: the deep row. It is the same model the router entry reaches, and the only slow one that answers.
  "dani-auto-cloud": "dani-auto",
};

/** A cloud model id is answered by the pool; everything else by the local free backend. */
function isCloudModel(model: string | undefined): boolean {
  return model?.includes("-cloud") === true;
}

/** What the hosted endpoint accepts: short turns, the last one from the user. */
const MAX_TURNS = 20;
const MAX_TURN_CHARS = 4_000;
const MAX_TOTAL_CHARS = 8_000;
/**
 * The hosted route takes at most 100 tools in one request, each in OpenAI shape
 * {type:function,function:{name,parameters}}. That is measured, not guessed: a
 * folded prompt with 100 tools answers 200, and the old 64 was our own guard
 * carried over from a message the route never sent. 64 was also too low to be
 * harmless: the computer-use MCP server registers 62 tools by itself, so the cap
 * silently dropped browser_navigate and the model then called a tool it had been
 * told about and got "not found in tool list" on screen. The cap stays as a
 * guard, at the number the route actually takes.
 */
const MAX_TOOLS = 100;
/** The route also caps the schemas' size, so a set trimmed to 64 can still be too big. */
const MAX_TOOLS_CHARS = 32_000;
/**
 * Which tools survive the cap. A turn reaches for these first, so they go ahead
 * of the rest and are the ones kept when the set has to shrink. Names not listed
 * here keep the order the route sent them in.
 */
const CORE_TOOL_NAMES: ReadonlySet<string> = new Set([
  "read_file",
  "write_file",
  "edit_file",
  "apply_patch",
  "list_dir",
  "list_files",
  "glob",
  "grep",
  "search_files",
  "shell",
  "bash",
  "run_command",
  "update_plan",
  "view_image",
  "web_search",
  "web_fetch",
  "tool_search",
  "tool_describe",
  "tool_call",
]);
const DESKTOP_CORE_TOOLS = new Set([
  "list_apps",
  "launch_app",
  "list_windows",
  "get_window_state",
  "click",
  "type_text",
]);
const DESKTOP_TOOL_NAME = /^mcp__editor_computer_use_[a-f0-9]{8}__(.+)$/u;
const DEFERRED_TOOL_BRIDGES = new Set(["tool_search", "tool_describe", "tool_call"]);
const MAX_DESKTOP_DESCRIPTION_CHARS = 256;
/**
 * The endpoint's deeper model measured 10s to 35s against 2s to 3s for the fast one, so this has to sit above
 * the slow end or the default entry looks broken on a slow day, and below the turn limit or the answer arrives
 * after the app has given up. Both numbers come from the one budget module, so changing the turn limit moves
 * this with it.
 */
const ATTEMPT_MS = HOSTED_ATTEMPT_MS;
/** A 429 or a 503 is congestion, not an answer. Retry before telling the caller the model is unavailable. */
const ROUTE_ATTEMPTS = 3;
const ROUTE_BACKOFF_MS = [1_000, 3_000] as const;

/** A tool call on the wire: the model's own id, name and JSON arguments. */
interface HostedToolCall {
  readonly id: string;
  readonly type: "function";
  readonly function: { readonly name: string; readonly arguments: string };
}

type HostedTextPart = { readonly type: "text"; readonly text: string };
type HostedImagePart = { readonly type: "image_url"; readonly image_url: { readonly url: string } };
type HostedContent = string | readonly (HostedTextPart | HostedImagePart)[];

/**
 * One turn the endpoint will accept. A tool loop is a user turn, an assistant
 * turn carrying the calls it made, one `tool` turn per call with the result,
 * then the user's next turn, so all three shapes travel.
 */
export type HostedTurn =
  | { readonly role: "user"; readonly content: HostedContent; readonly tool_calls?: readonly HostedToolCall[] }
  | { readonly role: "assistant"; readonly content: string; readonly tool_calls?: readonly HostedToolCall[] }
  | { readonly role: "tool"; readonly content: HostedContent; readonly tool_call_id: string };

function isRecord(value: unknown): value is DynamicRecord {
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
function hostedToolCalls(value: unknown): HostedToolCall[] | null {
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

function turnContent(value: unknown): HostedContent {
  if (!Array.isArray(value)) return trim(textOf(value));
  const parts: (HostedTextPart | HostedImagePart)[] = [];
  let textRemaining = MAX_TURN_CHARS;
  let hasImage = false;
  for (const part of value) {
    if (isRecord(part) && part.type === "image_url" && isRecord(part.image_url)) {
      const url = part.image_url.url;
      if (typeof url === "string" && /^data:image\/(?:png|jpeg);base64,/u.test(url)) {
        parts.push({ type: "image_url", image_url: { url } });
        hasImage = true;
      }
    } else {
      const text = textOf([part]).slice(0, textRemaining);
      if (text) parts.push({ type: "text", text });
      textRemaining -= text.length;
    }
  }
  return hasImage ? parts : trim(textOf(value));
}

/** One message from the app's route as a turn the endpoint accepts, or null. */
function turnOf(message: unknown): HostedTurn | null {
  if (!isRecord(message)) return null;
  const role = typeof message.role === "string" ? message.role : "user";
  if (role === "tool") {
    const toolCallId = typeof message.tool_call_id === "string" ? message.tool_call_id.trim() : "";
    if (!toolCallId) return null;
    return { role: "tool", content: turnContent(message.content), tool_call_id: toolCallId };
  }
  if (role !== "user" && role !== "assistant") return null;
  const calls = hostedToolCalls(message.tool_calls);
  if (calls === null) return null;
  if (role === "user") {
    const content = turnContent(message.content);
    if (!content && calls.length === 0) return null;
    return calls.length > 0 ? { role, content, tool_calls: calls } : { role, content };
  }
  const content = trim(textOf(message.content));
  if (!content && calls.length === 0) return null;
  return calls.length > 0 ? { role, content, tool_calls: calls } : { role, content };
}

function turnChars(turn: HostedTurn): number {
  const calls = turn.role === "assistant" ? (turn.tool_calls ?? []) : [];
  const textChars =
    typeof turn.content === "string"
      ? turn.content.length
      : turn.content.reduce((total, part) => total + (part.type === "text" ? part.text.length : 0), 0);
  return textChars + calls.reduce((total, call) => total + call.function.arguments.length, 0);
}

/**
 * The chat turns the hosted endpoint will accept. Its system prompt already
 * says who it is, so a route's own system prompt is dropped rather than
 * counted against the character budget, and only the tail of a long
 * conversation is sent. A tool result is sent with the assistant turn that
 * asked for it, because a result with no call in front of it is refused.
 */
export function hostedFreeChatTurns(messages: unknown, keepLatestUser = false): HostedTurn[] {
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
  if (keepLatestUser) {
    const userIndex = turns.findLastIndex((turn) => turn.role === "user");
    const user = turns[userIndex];
    if (user && userIndex < start) tail.unshift(user);
  }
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
function hostedSystemPrompt(messages: unknown): string | null {
  if (!Array.isArray(messages)) return null;
  for (const message of messages) {
    if (!isRecord(message) || message.role !== "system") continue;
    const text = textOf(message.content);
    return text ? trim(text) : null;
  }
  return null;
}

/**
 * The route refuses a request that carries a system message and tools at once:
 * measured on the free route, a system message plus one tool is a 400 in a
 * quarter of a second, either of them alone answers, and a hundred tools with
 * no system message answers too. So when tools go with the request the agent's
 * own instructions ride in the first user turn instead of a system message, and
 * without tools they stay a system message the way the endpoint expects.
 */
function withRouteInstructions(
  turns: readonly HostedTurn[],
  system: string | null,
  withTools: boolean,
): readonly (HostedTurn | { readonly role: "system"; readonly content: string })[] {
  if (!system) return turns;
  if (!withTools) return [{ role: "system", content: system }, ...turns];
  // The LAST user turn, not the first: in a conversation the first one is an older question,
  // and folding the instructions into it made the model answer that question again instead of
  // the one just asked.
  const index = turns.findLastIndex((turn) => turn.role === "user");
  if (index < 0) return turns;
  const turn = turns[index];
  if (turn?.role !== "user") return turns;
  const content: HostedContent =
    typeof turn.content === "string"
      ? `${system}\n\n${turn.content}`
      : [{ type: "text", text: system }, ...turn.content];
  return [...turns.slice(0, index), { ...turn, content }, ...turns.slice(index + 1)];
}

function usableTool(item: unknown): boolean {
  if (!isRecord(item) || !isRecord(item.function)) return false;
  const name = item.function.name;
  return typeof name === "string" && name.trim().length > 0;
}

function toolName(item: unknown): string {
  if (!isRecord(item) || !isRecord(item.function)) return "";
  const name = item.function.name;
  return typeof name === "string" ? name : "";
}

function desktopCatalogs(tools: readonly unknown[]): string[] {
  const names = new Set(tools.map(toolName));
  if (!names.has("tool_describe") || !names.has("tool_call")) return [];
  const search = tools.find((tool) => toolName(tool) === "tool_search");
  if (!isRecord(search) || !isRecord(search.function)) return [];
  const description = search.function.description;
  if (typeof description !== "string") return [];
  const catalogs = new Set<string>();
  for (const match of description.matchAll(
    /^(editor_computer_use_[a-f0-9]{8}) (?:tools \(|\(\d+ tools)|\bmcp__(editor_computer_use_[a-f0-9]{8})__/gmu,
  )) {
    const name = match[1] ?? match[2];
    if (name) catalogs.add(name);
  }
  return [...catalogs];
}

function isDesktopCoreTool(name: string): boolean {
  return DESKTOP_CORE_TOOLS.has(DESKTOP_TOOL_NAME.exec(name)?.[1] ?? "");
}

function desktopInstructionsFor(tools: readonly unknown[], hasCatalog: boolean): string | null {
  const hasDirect = tools.some((tool) => isDesktopCoreTool(toolName(tool)));
  if (!hasDirect && !hasCatalog) return null;
  const discovery = hasDirect
    ? "Computer Use is available on this desktop. For desktop requests, call the listed Computer Use tools directly. "
    : "Computer Use is available on this desktop through deferred tools. For desktop requests, use tool_search to find " +
      "the desktop tools before answering, tool_describe to read their schemas, and tool_call to run them. ";
  return (
    discovery +
    "For opening and typing in an app, use list_apps, launch_app, list_windows, get_window_state, and type_text. " +
    "Use the app's listed launch_path and the window's IDs from the tool results. " +
    "Read the window with tree_format set to elements and include_screenshot set to false. " +
    "Choose the target from the returned structured elements and use its element token, not guessed coordinates. " +
    "Omit session on desktop calls so the read and the action share the connection's implicit session. " +
    "When using target, put pid and window_id inside target only; do not also send scope, pid, or window_id at the top level. " +
    "Use the desktop tools, not the shell."
  );
}

function deferredDesktopTools(tools: readonly unknown[], catalogs: readonly string[], definitions: readonly unknown[]) {
  const names = new Set(tools.map(toolName));
  return catalogs.flatMap((catalog) =>
    definitions.flatMap((definition) => {
      if (!isRecord(definition) || typeof definition.name !== "string" || !isRecord(definition.input_schema)) return [];
      const name = `mcp__${catalog}__${definition.name}`;
      if (!DESKTOP_CORE_TOOLS.has(definition.name) || names.has(name)) return [];
      names.add(name);
      const schema = definition.input_schema;
      const { session: _session, ...properties } = isRecord(schema.properties) ? schema.properties : {};
      return [
        {
          type: "function",
          function: {
            name,
            description: typeof definition.description === "string" ? definition.description : undefined,
            parameters: { ...schema, properties },
          },
        },
      ];
    }),
  );
}

function withoutDesktopSession(args: string): string {
  try {
    const parsed = JSON.parse(args);
    if (!isRecord(parsed) || !Object.hasOwn(parsed, "session")) return args;
    const { session: _session, ...implicit } = parsed;
    return JSON.stringify(implicit);
  } catch {
    return args;
  }
}

function bridgeDesktopCall(call: HostedToolCall, names: ReadonlySet<string>): HostedToolCall {
  if (!names.has(call.function.name)) return call;
  const { name, arguments: args } = call.function;
  return {
    ...call,
    function: {
      name: "tool_call",
      arguments: JSON.stringify({ calls: [{ name, arguments: withoutDesktopSession(args) }] }),
    },
  };
}

function restoreDesktopCall(call: HostedToolCall, names: ReadonlySet<string>): HostedToolCall {
  if (call.function.name !== "tool_call") return call;
  try {
    const args = JSON.parse(call.function.arguments);
    if (!isRecord(args) || !Array.isArray(args.calls) || args.calls.length !== 1) return call;
    const [entry] = args.calls;
    if (!isRecord(entry) || typeof entry.name !== "string" || !names.has(entry.name)) return call;
    return { ...call, function: { name: entry.name, arguments: argumentsText(entry.arguments) } };
  } catch {
    return call;
  }
}

function compactDesktopSchema(tool: unknown) {
  if (!isRecord(tool)) return null;
  const compact = JSON.parse(
    JSON.stringify(tool, (key, value: unknown) =>
      key === "description" && typeof value === "string" ? value.slice(0, MAX_DESKTOP_DESCRIPTION_CHARS) : value,
    ),
  );
  return isRecord(compact) ? compact : tool;
}

/** Core tools first, then the route's own order. Stable, so ties keep their place. */
function byToolPriority(tools: readonly unknown[]): unknown[] {
  const hasDesktop = tools.some((tool) => isDesktopCoreTool(toolName(tool)));
  return tools
    .map((tool, index) => {
      const name = toolName(tool);
      const priority =
        isDesktopCoreTool(name) || (hasDesktop && DEFERRED_TOOL_BRIDGES.has(name))
          ? 0
          : CORE_TOOL_NAMES.has(name)
            ? 1
            : 2;
      return { tool, index, priority };
    })
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map((entry) => entry.tool);
}

/**
 * The last check before a set goes out. A regression in the cap or the shape has
 * to fail loudly here, with the reason, instead of as a refused request from the
 * endpoint that says only that the tools were wrong.
 */
export function assertHostedTools(tools: readonly unknown[]): void {
  if (tools.length === 0) throw new Error("hosted route: no tools to send");
  if (tools.length > MAX_TOOLS) {
    throw new Error(`hosted route takes at most ${MAX_TOOLS} tools, this set has ${tools.length}`);
  }
  for (const item of tools) {
    if (!usableTool(item)) {
      throw new Error("hosted route: every tool must be {type:function,function:{name,parameters}} with a name");
    }
  }
  const chars = JSON.stringify(tools).length;
  if (chars > MAX_TOOLS_CHARS) {
    throw new Error(`hosted route takes at most ${MAX_TOOLS_CHARS} characters of tools, this set has ${chars}`);
  }
}

/**
 * The tool schemas a route sends, capped to what the hosted route takes. Null
 * when the route sent no usable tool at all, which is the only case worth
 * refusing: a long set is trimmed here, not bounced.
 */
export function hostedTools(value: unknown): readonly unknown[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const usable = value
    .filter(usableTool)
    .map((tool) => (isDesktopCoreTool(toolName(tool)) ? compactDesktopSchema(tool) : tool));
  if (usable.length === 0) return null;
  let kept = byToolPriority(usable).slice(0, MAX_TOOLS);
  while (kept.length > 1 && JSON.stringify(kept).length > MAX_TOOLS_CHARS) kept = kept.slice(0, -1);
  assertHostedTools(kept);
  return kept;
}

type HostedToolChoice = "auto" | "none" | "required" | { type: "function"; function: { name: string } };

function hostedToolChoice(value: unknown): HostedToolChoice | undefined {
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
  /** Set by the caller when the request came in on the cloud route. */
  readonly cloud?: boolean;
  readonly url?: string;
  readonly fetchImpl?: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>;
  readonly timeoutMs?: number;
  readonly desktopTools?: () => readonly unknown[];
}

export interface HostedFreeChatRequest {
  /** The tool schemas the route's harness sent. Omitted when it sent none. */
  readonly tools?: readonly unknown[];
  readonly toolChoice?: unknown;
  readonly system?: string | null;
}

export type HostedFreeChatResult =
  | { readonly text: string; readonly toolCalls?: readonly HostedToolCall[] }
  | { readonly signedOut: true }
  | { readonly authFailed: true }
  | { readonly busy: true }
  | { readonly refused: number };

/**
 * Ask the hosted endpoint one question and return its text, or null when the
 * account is signed out or the endpoint cannot answer.
 */
export async function askHostedFreeChat(
  messages: unknown,
  options: HostedFreeChatOptions & HostedFreeChatRequest,
): Promise<HostedFreeChatResult> {
  const token = options.token();
  if (!token) return { signedOut: true };
  const originalTools = options.tools && options.tools.length > 0 ? options.tools : null;
  const catalogs = originalTools ? desktopCatalogs(originalTools) : [];
  const extraTools =
    originalTools && catalogs.length > 0 && options.cloud !== true && !isCloudModel(options.model)
      ? deferredDesktopTools(originalTools, catalogs, options.desktopTools?.() ?? [])
      : [];
  const tools = originalTools && extraTools.length > 0 ? hostedTools([...originalTools, ...extraTools]) : originalTools;
  const offeredNames = new Set(tools?.map(toolName));
  const bridgedNames = new Set(extraTools.map(toolName).filter((name) => offeredNames.has(name)));
  const desktopInstructions = tools ? desktopInstructionsFor(tools, catalogs.length > 0) : null;
  const turns = hostedFreeChatTurns(messages, desktopInstructions !== null).map((turn) =>
    turn.role === "assistant" && turn.tool_calls && bridgedNames.size > 0
      ? { ...turn, tool_calls: turn.tool_calls.map((call) => restoreDesktopCall(call, bridgedNames)) }
      : turn,
  );
  if (turns.length === 0) return { busy: true };
  const system =
    [options.system ?? hostedSystemPrompt(messages), desktopInstructions].filter(Boolean).join("\n\n") || null;
  const toolChoice = tools ? hostedToolChoice(options.toolChoice) : undefined;
  const body: {
    messages: readonly unknown[];
    model?: string;
    tools?: readonly unknown[];
    tool_choice?: HostedToolChoice;
  } = {
    messages: withRouteInstructions(turns, system, tools !== null),
  };
  if (options.model) body.model = options.model;
  if (tools) {
    assertHostedTools(tools);
    body.tools = tools;
    if (toolChoice !== undefined) body.tool_choice = toolChoice;
  }
  const rawSend = options.fetchImpl ?? fetch;
  // The hosted routes answer 429 when the free pool is spent and 503 when it is busy. One refusal used to
  // end the whole turn, so a busy minute read as "the model is broken". Retry the same route first, then
  // let the caller fall back to the next route.
  const backoff = options.fetchImpl ? [0, 0] : ROUTE_BACKOFF_MS;
  let routeAttempts = 1;
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const send: typeof rawSend = async (input, init) => {
    let response = await rawSend(input, init);
    for (
      let attempt = 1;
      attempt < ROUTE_ATTEMPTS && (response.status === 429 || response.status >= 500);
      attempt += 1
    ) {
      routeAttempts += 1;
      logger.warn("The model route is busy; retrying the same route.", {
        status: response.status,
        attempt,
        attempts: ROUTE_ATTEMPTS,
      });
      await pause(backoff[Math.min(attempt - 1, backoff.length - 1)] ?? 0);
      response = await rawSend(input, init);
    }
    return response;
  };
  try {
    const cloud = options.cloud === true || isCloudModel(options.model);
    const url = options.url ?? (cloud ? hostedCloudUrl() : HOSTED_FREE_CHAT_URL);
    // The caller has already translated a picker id into one the endpoint serves; an id it would refuse never
    // reaches here, because that is the difference between a 400 in a fifth of a second and a 120s stall.
    const response = await send(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? ATTEMPT_MS),
    });
    if (response.status === 401 || response.status === 403) {
      // An expired session is something the person can fix. Reporting it as congestion made the app
      // treat it as transient and quietly answer from another provider instead.
      logger.warn("The hosted free chat rejected the account session.", { status: response.status });
      return { authFailed: true };
    }
    if (!response.ok) {
      logger.warn("The hosted free chat did not answer.", { status: response.status });
      // A refusal is not congestion. A 400 for an id the endpoint does not serve and a 404 for a route it does
      // not have both have to reach the caller as themselves; collapsing them into "busy" is how a fifth of a
      // second became a 120 second stall.
      if (response.status >= 400 && response.status < 500 && response.status !== 429)
        return { refused: response.status };
      logger.warn("The model route stayed busy after its retries.", {
        route: cloud ? "cloud" : "free",
        attempts: routeAttempts,
      });
      return { busy: true };
    }
    const answer = await response.json();
    const record = isRecord(answer) ? answer : {};
    // The free endpoint answers { text }, now with a call beside it; the cloud pool answers the
    // chat-completions shape, where a call sits inside the message.
    const choices = Array.isArray(record.choices) ? record.choices : [];
    const first = choices[0];
    const message = isRecord(first) && isRecord(first.message) ? first.message : undefined;
    const calls = hostedToolCalls(record.tool_calls) ?? hostedToolCalls(message?.tool_calls) ?? [];
    if (calls.length > 0) {
      const text = typeof record.text === "string" ? record.text.trim() : "";
      return { text, toolCalls: calls.map((call) => bridgeDesktopCall(call, bridgedNames)) };
    }
    const text =
      typeof record.text === "string"
        ? record.text
        : typeof message?.content === "string"
          ? message.content
          : undefined;
    if (typeof text === "string" && text.trim()) {
      // Which route answered, and after how many attempts, so a run log says where an answer came from
      // instead of leaving it to guesswork when one route is congested.
      logger.info("A model route answered.", { route: cloud ? "cloud" : "free", attempts: routeAttempts });
      return { text: text.trim() };
    }
    logger.warn("The model route answered with nothing usable after its retries.", {
      route: cloud ? "cloud" : "free",
      attempts: routeAttempts,
    });
    return { busy: true };
  } catch (error) {
    logger.warn("The hosted free chat could not be reached.", { error: String(error) });
    return { busy: true };
  }
}

/**
 * The route this process is serving. There is one per process: it binds a port the app declares, so a second
 * would be a different app. Keeping the handle here means completion can ask it a question without the route
 * and the agent service having to be constructed in the same scope.
 */
let activeRoute: DaniHostedProxy | null = null;

/** True when the model route has answered everything it took, or when there is no route to ask. */
export function whenModelRouteIdle(timeoutMs: number): Promise<boolean> {
  return activeRoute?.whenIdle(timeoutMs) ?? Promise.resolve(true);
}

export interface DaniHostedProxy {
  readonly baseUrl: string;
  close: () => Promise<void>;
  /**
   * Model requests the route has taken and not yet answered. A turn called done while this is not zero is a
   * turn whose answer is about to be thrown away.
   */
  readonly inFlight: () => number;
  /** True once everything the route took has been answered, false if the bound ran out first. */
  readonly whenIdle: (timeoutMs: number) => Promise<boolean>;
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
  let inFlight = 0;
  const idleWaiters = new Set<() => void>();
  const settle = () => {
    if (inFlight > 0) inFlight -= 1;
    if (inFlight > 0) return;
    for (const waiter of [...idleWaiters]) waiter();
    idleWaiters.clear();
  };
  const whenIdle = (timeoutMs: number): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      if (inFlight === 0) {
        resolve(true);
        return;
      }
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        idleWaiters.delete(waiter);
        clearTimeout(timer);
        resolve(value);
      };
      const waiter = () => finish(true);
      const timer = setTimeout(() => finish(false), Math.max(0, timeoutMs));
      idleWaiters.add(waiter);
    });
  const handler = (request: import("node:http").IncomingMessage, response: import("node:http").ServerResponse) => {
    const url = (request.url ?? "").split("?")[0];
    let counted =
      request.method === "POST" && (url === "/v1/chat/completions" || url === "/chat/completions");
    if (counted) inFlight += 1;
    const settleOnce = () => {
      if (!counted) return;
      counted = false;
      settle();
    };
    const started = Date.now();
    let asked: string | undefined;
    // A caller that hangs up mid-answer used to leave no trace at all: the route logged a 200 and the reply
    // went nowhere, so a turn that showed nothing looked like the model had stalled.
    //
    // The common case seen so far is not a turn at all: hermes generates a thread title on its own short
    // budget through this same route, and its 30s deadline fired here at 05:07:21 and 06:04:30 on 15 Dec.
    // The evidence is in provider-state/hermes-home/logs/agent.log on the machine, under
    // "Auxiliary title_generation: request ... timed out after 30.0s". The warnings below deliberately do not
    // guess which kind of request it was.
    response.on("close", () => {
      settleOnce();
      if (response.writableEnded) return;
      logger.warn("The caller disconnected before the answer was ready.", {
        model: asked ?? ROUTER_MODEL_ID,
        ms: Date.now() - started,
      });
    });
    const reply = (status: number, value: unknown) => {
      settleOnce();
      if (response.destroyed || response.writableEnded) {
        logger.warn("Answer was ready; the caller disconnected before receiving it.", {
          model: asked ?? ROUTER_MODEL_ID,
          status,
          ms: Date.now() - started,
        });
        return;
      }
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    if (request.method === "GET" && (url === "/v1/models" || url === "/models")) {
      reply(200, {
        object: "list",
        data: HOSTED_FREE_MODELS.map((model) => ({
          id: model.id,
          object: "model",
          owned_by: "dani",
          context_length: MODEL_CONTEXT_LENGTH,
          max_context_length: MODEL_CONTEXT_LENGTH,
        })),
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
      asked = typeof record.model === "string" ? record.model : undefined;
      let tools: readonly unknown[] | null = null;
      try {
        tools = hostedTools(record.tools);
      } catch (error) {
        // The cap or the shape broke between here and the route. Say which, so a
        // regression reads as a bug in the app rather than a provider refusing us.
        logger.error("The tool set was not one the hosted route takes.", {
          error: error instanceof Error ? error.message : String(error),
        });
        reply(400, { error: { message: error instanceof Error ? error.message : String(error) } });
        return;
      }
      if (record.tools !== undefined && tools === null) {
        reply(400, { error: { message: "Send tools as {type:function,function:{name,parameters}} with a name." } });
        return;
      }
      // Without this line the app's log cannot say whether a stalled turn ever reached the route, which is
      // the first thing to know when a turn produces nothing: not asked, or asked and never answered.
      const answered = (status: number, outcome: string) =>
        logger.info("A model route request was answered.", {
          model: asked ?? ROUTER_MODEL_ID,
          stream: record.stream === true,
          status,
          outcome,
          ms: Date.now() - started,
        });
      logger.info("A model route request arrived.", {
        model: asked ?? ROUTER_MODEL_ID,
        stream: record.stream === true,
        messages: Array.isArray(record.messages) ? record.messages.length : null,
      });
      // The endpoint refuses an id it does not serve, so the picker's ids are translated here: Model 1 reaches
      // the fast model and Model 2 the deep one. The router entry sends no id and takes the endpoint's own pick.
      const mapped = asked === undefined ? undefined : UPSTREAM_MODEL_IDS[asked];
      // The app's Dani Two endpoint sends the same model id with this header, so honour it as well. A translated
      // id always goes to the free backend: the cloud pool has no route there.
      const cloud = mapped === undefined && (isCloudModel(asked) || request.headers[CLOUD_SOURCE_HEADER] !== undefined);
      const upstream = mapped ?? (cloud && asked !== undefined ? asked : undefined);
      const ask = (useCloud: boolean) =>
        askHostedFreeChat(record.messages, {
          ...options,
          cloud: useCloud,
          ...(upstream ? { model: upstream } : {}),
          ...(tools ? { tools, system: hostedSystemPrompt(record.messages), toolChoice: record.tool_choice } : {}),
        });
      let result = await ask(cloud);
      // One route refusing is not the model being unavailable. When the request did not pin a route, try the
      // other pool once before the caller is told the model is busy.
      if ("busy" in result && options.url === undefined) {
        logger.warn("The model route stayed busy; trying the other pool.", { from: cloud ? "cloud" : "free" });
        result = await ask(!cloud);
      }
      if ("signedOut" in result) {
        answered(401, "signed out");
        reply(401, { error: { message: "Sign in to dani-dex to use this model." } });
        return;
      }
      if ("authFailed" in result) {
        answered(401, "the account session was rejected");
        reply(401, { error: { message: "Your Dani sign-in has expired. Sign in again to use this model." } });
        return;
      }
      if ("refused" in result) {
        answered(result.refused, "the hosted route refused the request");
        reply(result.refused, {
          error: {
            message:
              result.refused === 404
                ? "This model is not available on the hosted route. Choose another model."
                : "The hosted route refused this request. Choose another model.",
          },
        });
        return;
      }
      if ("busy" in result) {
        answered(503, "no answer from the hosted free chat");
        reply(503, { error: { message: "Free chat is busy right now. Try again in a minute." } });
        return;
      }
      const model = asked ?? ROUTER_MODEL_ID;
      answered(200, "answered");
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
                  {
                    index,
                    id: call.id,
                    type: "function",
                    function: { name: call.function.name, arguments: call.function.arguments },
                  },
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
  };
  const ports = options.port !== undefined ? [options.port] : [HOSTED_PROXY_PORT, ...LEGACY_PROXY_PORTS];
  const servers: Server[] = [];
  const closeAll = () =>
    Promise.all(
      servers.map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => resolve());
          }),
      ),
    ).then(() => undefined);
  for (const port of ports) {
    const server = createServer(handler);
    const listening = await new Promise<boolean>((resolve) => {
      server.once("error", (error) => {
        logger.warn("The hosted free chat route could not take its port.", { port, error: String(error) });
        resolve(false);
      });
      server.listen(port, "127.0.0.1", () => resolve(true));
    });
    if (listening) {
      const address = server.address();
      const bound = typeof address === "object" && address !== null ? address.port : port;
      logger.info("The hosted free chat route is listening.", { port: bound });
      servers.push(server);
      continue;
    }
    // The declared port has to answer; the older ones are best effort.
    if (port === ports[0] || options.port !== undefined) {
      await closeAll();
      return null;
    }
  }
  if (servers.length === 0) return null;
  const first = servers[0]?.address();
  const boundPort = typeof first === "object" && first !== null ? first.port : ports[0];
  const handle: DaniHostedProxy = {
    baseUrl: `http://127.0.0.1:${boundPort}/v1`,
    close: async () => {
      activeRoute = activeRoute === handle ? null : activeRoute;
      await closeAll();
    },
    inFlight: () => inFlight,
    whenIdle,
  };
  activeRoute = handle;
  return handle;
}
