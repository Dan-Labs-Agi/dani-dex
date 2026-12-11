import { createServer, type Server } from "node:http";
import { HOSTED_ATTEMPT_MS } from "@openbot/contracts/dani-turn-budget";
import { createOpenBotLogger } from "@openbot/logging";
import { freeRouteCloudUrl } from "./free-route-endpoint";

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
  return model !== undefined && model.includes("-cloud");
}

/** What the hosted endpoint accepts: short turns, the last one from the user. */
const MAX_TURNS = 20;
const MAX_TURN_CHARS = 4_000;
const MAX_TOTAL_CHARS = 8_000;
/**
 * The endpoint's deeper model measured 10s to 35s against 2s to 3s for the fast one, so this has to sit above
 * the slow end or the default entry looks broken on a slow day, and below the turn limit or the answer arrives
 * after the app has given up. Both numbers come from the one budget module, so changing the turn limit moves
 * this with it.
 */
const ATTEMPT_MS = HOSTED_ATTEMPT_MS;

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
  /** Set by the caller when the request came in on the cloud route. */
  readonly cloud?: boolean;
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
): Promise<{ text: string } | { signedOut: true } | { authFailed: true } | { busy: true } | { refused: number }> {
  const token = options.token();
  if (!token) return { signedOut: true };
  const turns = hostedFreeChatTurns(messages);
  if (turns.length === 0) return { busy: true };
  const send = options.fetchImpl ?? fetch;
  try {
    const cloud = options.cloud === true || isCloudModel(options.model);
    const url = options.url ?? (cloud ? hostedCloudUrl() : HOSTED_FREE_CHAT_URL);
    // The caller has already translated a picker id into one the endpoint serves; an id it would refuse never
    // reaches here, because that is the difference between a 400 in a fifth of a second and a 120s stall.
    const payload = options.model ? { messages: turns, model: options.model } : { messages: turns };
    const response = await send(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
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
      return { busy: true };
    }
    const body: unknown = await response.json();
    const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    // The free endpoint answers { text }; the cloud pool answers the chat-completions shape.
    const choices = Array.isArray(record.choices) ? record.choices : [];
    const first = choices[0] as { message?: { content?: unknown } } | undefined;
    const text =
      typeof record.text === "string"
        ? record.text
        : typeof first?.message?.content === "string"
          ? first.message.content
          : undefined;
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
  const handler = (request: import("node:http").IncomingMessage, response: import("node:http").ServerResponse) => {
    const url = (request.url ?? "").split("?")[0];
    const reply = (status: number, value: unknown) => {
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
      const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
      const asked = typeof record.model === "string" ? record.model : undefined;
      const started = Date.now();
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
      const cloud =
        mapped === undefined &&
        (isCloudModel(asked) || request.headers[CLOUD_SOURCE_HEADER] !== undefined);
      const upstream = mapped ?? (cloud && asked !== undefined ? asked : undefined);
      const result = await askHostedFreeChat(record.messages, {
        ...options,
        cloud,
        ...(upstream ? { model: upstream } : {}),
      });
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
  return {
    baseUrl: `http://127.0.0.1:${boundPort}/v1`,
    close: closeAll,
  };
}
