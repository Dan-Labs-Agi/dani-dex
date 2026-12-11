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
export const HOSTED_FREE_CHAT_URL = "https://auth.dani.danlab.dev/v1/free-chat";
export const HOSTED_PROXY_PORT = 4191;

/** The router entry: the endpoint picks which free model answers. */
export const ROUTER_MODEL_ID = "dani-auto";

/** The models the app offers on this route. */
export const HOSTED_FREE_MODELS = [
  { id: ROUTER_MODEL_ID, name: "Dani Auto" },
  { id: "dani-free", name: "Dani Free" },
  { id: "dani-free-fast", name: "Dani Free Fast" },
] as const;

/** What the hosted endpoint accepts: short turns, the last one from the user. */
const MAX_TURNS = 20;
const MAX_TURN_CHARS = 4_000;
const MAX_TOTAL_CHARS = 8_000;
/**
 * The endpoint's deeper model measured 10s to 35s against 2s to 3s for the
 * fast one, so the wait here has to sit above the slow end or the default
 * entry looks broken on a slow day.
 */
const ATTEMPT_MS = 90_000;

export interface HostedTurn {
  readonly role: "user" | "assistant";
  readonly content: string;
}

function contentOf(message: unknown): { role: string; content: string } | null {
  if (typeof message !== "object" || message === null) return null;
  const record = message as { role?: unknown; content?: unknown };
  const role = typeof record.role === "string" ? record.role : "user";
  const content =
    typeof record.content === "string"
      ? record.content
      : Array.isArray(record.content)
        ? record.content
            .map((part) => {
              if (typeof part === "string") return part;
              const text = (part as { text?: unknown } | null)?.text;
              return typeof text === "string" ? text : "";
            })
            .join(" ")
        : "";
  return content.trim() ? { role, content: content.trim() } : null;
}

/**
 * The chat turns the hosted endpoint will accept. Its system prompt already
 * says who it is, so a route's own system prompt is dropped rather than
 * counted against the character budget, and only the tail of a long
 * conversation is sent.
 */
export function hostedFreeChatTurns(messages: unknown): HostedTurn[] {
  if (!Array.isArray(messages)) return [];
  const turns: HostedTurn[] = [];
  for (const message of messages) {
    const parsed = contentOf(message);
    if (!parsed) continue;
    if (parsed.role !== "user" && parsed.role !== "assistant") continue;
    turns.push({
      role: parsed.role,
      content: parsed.content.length > MAX_TURN_CHARS ? parsed.content.slice(0, MAX_TURN_CHARS) : parsed.content,
    });
  }
  const tail: HostedTurn[] = [];
  let chars = 0;
  for (let index = turns.length - 1; index >= 0 && tail.length < MAX_TURNS; index -= 1) {
    const turn = turns[index];
    if (!turn) continue;
    if (chars + turn.content.length > MAX_TOTAL_CHARS) break;
    tail.unshift(turn);
    chars += turn.content.length;
  }
  while (tail.length > 0 && tail[tail.length - 1]?.role !== "user") tail.pop();
  return tail;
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

/**
 * Ask the hosted endpoint one question and return its text, or null when the
 * account is signed out or the endpoint cannot answer. Model names never leave
 * this function.
 */
export async function askHostedFreeChat(
  messages: unknown,
  options: HostedFreeChatOptions,
): Promise<{ text: string } | { signedOut: true } | { busy: true }> {
  const token = options.token();
  if (!token) return { signedOut: true };
  const turns = hostedFreeChatTurns(messages);
  if (turns.length === 0) return { busy: true };
  const send = options.fetchImpl ?? fetch;
  try {
    const response = await send(options.url ?? HOSTED_FREE_CHAT_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(options.model ? { messages: turns, model: options.model } : { messages: turns }),
      signal: AbortSignal.timeout(options.timeoutMs ?? ATTEMPT_MS),
    });
    if (!response.ok) {
      logger.warn("The hosted free chat did not answer.", { status: response.status });
      return { busy: true };
    }
    const body: unknown = await response.json();
    const text = typeof body === "object" && body !== null ? (body as { text?: unknown }).text : undefined;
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
      const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
      const asked = typeof record.model === "string" ? record.model : undefined;
      // Only a pinned model is passed on: the router entry leaves the choice to
      // the endpoint, and an unknown id is answered by the endpoint's own pick.
      const pinned =
        asked !== undefined && asked !== ROUTER_MODEL_ID && HOSTED_FREE_MODELS.some((model) => model.id === asked)
          ? asked
          : undefined;
      const result = await askHostedFreeChat(record.messages, { ...options, ...(pinned ? { model: pinned } : {}) });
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
      if (record.stream === true) {
        response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        const delta = { id, object: "chat.completion.chunk", created, model };
        response.write(
          `data: ${JSON.stringify({ ...delta, choices: [{ index: 0, delta: { role: "assistant", content: result.text }, finish_reason: null }] })}\n\n`,
        );
        response.write(`data: ${JSON.stringify({ ...delta, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
        response.write("data: [DONE]\n\n");
        response.end();
        return;
      }
      reply(200, {
        id,
        object: "chat.completion",
        created,
        model,
        choices: [{ index: 0, message: { role: "assistant", content: result.text }, finish_reason: "stop" }],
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
