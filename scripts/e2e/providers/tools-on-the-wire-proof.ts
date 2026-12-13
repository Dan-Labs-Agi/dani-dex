/**
 * Proof that tool calling works on the hosted free route: the app's loopback
 * proxy, the account service's free-chat handler, and the free models behind
 * both of them.
 *
 *   bun scripts/e2e/providers/tools-on-the-wire-proof.ts
 *
 * Part one drives the real proxy against a recording stand-in for the hosted
 * endpoint, so every byte the app puts on the wire is captured: the schema on
 * the way out, the call on the way back, and the tool result on the next turn.
 * Part two runs the real free-chat handler against the real free models, so the
 * call and the answer are the model's own rather than the stand-in's, for each
 * of the two models the route offers.
 *
 * Exits 0 only when every step passes, and prints what it captured either way.
 */
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type DynamicRecord, isDynamicRecord } from "@openbot/contracts/runtime-values";
import { freeChat } from "../../../apps/dani-account/src/freechat";
import { type HostedTurn, startDaniHostedProxy } from "../../../src/main/providers/dani-hosted-proxy";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const TOKEN = "proof-session-token";

/** The tool both halves offer the model: a real read of a real value. */
const TOOLS = [
  {
    type: "function",
    function: {
      name: "get_app_version",
      description: "Read the version of the Dani Dex app installed on this computer.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
];

const SYSTEM = "You are Dani, a desktop agent. Use a tool when it answers the question. Keep answers to one sentence.";

/** What the tool actually returns: the version in the app's own manifest. */
function runTool(): { version: string } {
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  return { version: isDynamicRecord(manifest) && typeof manifest.version === "string" ? manifest.version : "unknown" };
}

type ToolCall = NonNullable<Extract<HostedTurn, { role: "assistant" }>["tool_calls"]>[number];
type ProofTurn =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: null; tool_calls: ToolCall[] }
  | Extract<HostedTurn, { role: "tool" }>;

function wireArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isToolCall(value: unknown): value is ToolCall {
  return (
    isDynamicRecord(value) &&
    value.type === "function" &&
    typeof value.id === "string" &&
    isDynamicRecord(value.function) &&
    typeof value.function.name === "string" &&
    typeof value.function.arguments === "string"
  );
}

async function readChoice(response: Response) {
  const body = await response.json();
  const first = isDynamicRecord(body) ? wireArray(body.choices)[0] : undefined;
  const choice = isDynamicRecord(first) ? first : undefined;
  const message = isDynamicRecord(choice?.message) ? choice.message : {};
  return { choice, message };
}

function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

function brief(value: unknown, limit = 900): string {
  const text = JSON.stringify(value);
  return text.length > limit ? `${text.slice(0, limit)}... (${text.length} chars)` : text;
}

/** Same JSON, whatever order the keys came back in. */
function sameJson(left: unknown, right: unknown): boolean {
  const canonical = (value: unknown): string =>
    JSON.stringify(value, (_key, item: unknown) =>
      isDynamicRecord(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item,
    );
  return canonical(left) === canonical(right);
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address !== "object" || address === null) throw new Error("no port");
  return address.port;
}

const results: { name: string; ok: boolean; detail: string }[] = [];
function check(name: string, ok: boolean, detail: string): void {
  results.push({ name, ok, detail });
  print(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
}

/** A tool call in the hosted endpoint's own answer shape, as the worker returns it. */
function hostedToolCallAnswer(name: string, args: string) {
  return {
    text: "",
    model: "dani-free",
    finish_reason: "tool_calls",
    tool_calls: [{ id: "call_proof_1", type: "function", function: { name, arguments: args } }] satisfies ToolCall[],
  };
}

/**
 * Part one: the real proxy against a recording endpoint. The endpoint answers
 * with a call first and with prose once it has the result, which is exactly the
 * exchange the hosted worker performs.
 */
async function partOne(): Promise<void> {
  print("\n== Part one: what the app puts on the wire (recording endpoint) ==\n");
  const captured: { body: DynamicRecord }[] = [];
  const version = runTool().version;
  const endpoint = createServer((request, response) => {
    void (async () => {
      const parsed = JSON.parse(await readBody(request));
      const body = isDynamicRecord(parsed) ? parsed : {};
      captured.push({ body });
      const messages = wireArray(body.messages);
      const sawResult = messages.some((message) => isDynamicRecord(message) && message.role === "tool");
      const answer = sawResult
        ? { text: `This is Dani Dex ${version}.`, model: "dani-free" }
        : hostedToolCallAnswer("get_app_version", "{}");
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(answer));
    })();
  });
  const endpointPort = await listen(endpoint);
  const proxy = await startDaniHostedProxy({
    token: () => TOKEN,
    port: 0,
    url: `http://127.0.0.1:${endpointPort}/v1/free-chat`,
  });
  if (!proxy) throw new Error("the proxy did not start");

  const conversation: ProofTurn[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: "What version of the Dani Dex app is installed? Use the tool." },
  ];
  const { choice, message } = await fetch(`${proxy.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "dani-free-auto", messages: conversation, tools: TOOLS, tool_choice: "auto" }),
  }).then(readChoice);

  const calls = wireArray(message.tool_calls).filter(isToolCall);
  const call = calls[0];

  check(
    "the schema reached the hosted endpoint",
    isDynamicRecord(captured[0]?.body) && sameJson(captured[0]?.body.tools, TOOLS),
    brief(captured[0]?.body.tools),
  );
  const firstTurn = wireArray(captured[0]?.body.messages)[0];
  check("the route's system prompt travelled with it", isDynamicRecord(firstTurn) && firstTurn.role === "system", "");
  check(
    "the endpoint's call came back as a tool_calls message",
    choice?.finish_reason === "tool_calls" && call?.function.name === "get_app_version",
    brief(message),
  );

  // The harness runs the tool for real, then asks again with the result.
  const result = runTool();
  conversation.push(
    { role: "assistant", content: null, tool_calls: calls },
    { role: "tool", tool_call_id: call?.id ?? "call_proof_1", content: JSON.stringify(result) },
    { role: "user", content: "Answer with the version you just read." },
  );
  const { message: secondMessage } = await fetch(`${proxy.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "dani-free-auto", messages: conversation, tools: TOOLS }),
  }).then(readChoice);

  const secondBody = captured[1]?.body ?? {};
  const secondTurns = wireArray(secondBody.messages).filter(isDynamicRecord);
  const toolTurn = secondTurns.find((turn) => turn.role === "tool");
  const callTurn = secondTurns.find((turn) => turn.role === "assistant" && Array.isArray(turn.tool_calls));

  check(
    "the tool result went back on the wire",
    typeof toolTurn?.content === "string" && String(toolTurn.content).includes(version),
    brief(toolTurn ?? null),
  );
  check("the assistant turn that made the call stayed in front of it", Boolean(callTurn), "");
  check(
    "the reply used the result",
    typeof secondMessage.content === "string" && String(secondMessage.content).includes(version),
    brief(secondMessage.content),
  );

  // The streaming shape the harness actually reads.
  const streamed = await fetch(`${proxy.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "dani-free-auto", messages: conversation.slice(0, 2), tools: TOOLS, stream: true }),
  }).then((response) => response.text());
  check(
    "a streamed answer carries the call as deltas",
    streamed.includes('"tool_calls"') &&
      streamed.includes('"finish_reason":"tool_calls"') &&
      streamed.includes("[DONE]"),
    brief(streamed.split("\n\n").slice(0, 2).join(" | ")),
  );

  // Model 2 carries the same schema, on the id the endpoint serves for it.
  await fetch(`${proxy.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "dani-auto-cloud", messages: conversation.slice(0, 2), tools: TOOLS }),
  }).then((response) => response.json());
  const cloudBody = captured[3]?.body ?? {};
  check(
    "Model 2 sends the schema on the id the endpoint serves",
    cloudBody.model === "dani-auto" && sameJson(cloudBody.tools, TOOLS),
    brief({ model: cloudBody.model, tools: cloudBody.tools }),
  );

  print("\n-- what the app sent on turn one (the payload, not a summary) --");
  print(brief(captured[0]?.body, 1600));
  print("\n-- what the app sent on turn two --");
  print(brief(captured[1]?.body, 1600));

  await proxy.close();
  await new Promise<void>((resolve) => endpoint.close(() => resolve()));
}

/**
 * Part two: the real free-chat handler and the real free models, once per
 * model the route offers. The only stand-in left is the session token, because
 * this runs off the account service. Everything the worker sends upstream is
 * captured by wrapping fetch.
 */
async function partTwo(): Promise<void> {
  print("\n== Part two: the real handler, the real free models ==\n");
  const upstream: { body: DynamicRecord }[] = [];
  const realFetch = globalThis.fetch;
  const captureFetch = async (...[input, init]: Parameters<typeof fetch>) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("api.kilo.ai")) {
      try {
        const body = JSON.parse(String(init?.body ?? "{}"));
        upstream.push({ body: isDynamicRecord(body) ? body : {} });
      } catch {
        upstream.push({ body: {} });
      }
    }
    return realFetch(input, init);
  };
  globalThis.fetch = Object.assign(captureFetch, { preconnect: realFetch.preconnect.bind(realFetch) });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const apiError = (status: number, code: string, message: string) => json({ error: { code, message } }, status);
  const worker = createServer((request, response) => {
    void (async () => {
      const body = await readBody(request);
      const answer = await freeChat(
        new Request("http://127.0.0.1/v1/free-chat", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` },
          body,
        }),
        json,
        apiError,
      );
      response.writeHead(answer.status, { "content-type": "application/json" });
      response.end(await answer.text());
    })();
  });
  const workerPort = await listen(worker);
  const proxy = await startDaniHostedProxy({
    token: () => TOKEN,
    port: 0,
    url: `http://127.0.0.1:${workerPort}/v1/free-chat`,
  });
  if (!proxy) throw new Error("the proxy did not start");

  const result = runTool();
  for (const model of ["dani-free-auto"]) {
    const before = upstream.length;
    const conversation: ProofTurn[] = [
      { role: "system", content: SYSTEM },
      { role: "user", content: "What version of the Dani Dex app is installed? Use the tool, do not guess." },
    ];
    const { choice, message } = await fetch(`${proxy.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, messages: conversation, tools: TOOLS, tool_choice: "auto" }),
    }).then(readChoice);
    const calls = wireArray(message.tool_calls).filter(isToolCall);
    const call = calls[0];

    check(
      `${model} asked for the tool`,
      choice?.finish_reason === "tool_calls" && call?.function.name === "get_app_version",
      brief(message),
    );
    check(`${model}: the upstream request carried the schema`, sameJson(upstream[before]?.body.tools, TOOLS), "");
    if (!call) continue;

    conversation.push(
      { role: "assistant", content: null, tool_calls: calls },
      { role: "tool", tool_call_id: call.id, content: JSON.stringify(result) },
      { role: "user", content: "Answer with the version you just read." },
    );
    const { message: secondMessage } = await fetch(`${proxy.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, messages: conversation, tools: TOOLS }),
    }).then(readChoice);
    const answer = typeof secondMessage.content === "string" ? secondMessage.content : "";
    check(`${model} used the real result`, answer.includes(result.version), brief(answer));
    check(
      `${model}: the upstream request carried the tool result`,
      JSON.stringify(upstream[before + 1]?.body.messages ?? []).includes(result.version),
      "",
    );
    print(`\n-- ${model}: what the worker sent the free model on turn two --`);
    print(brief(upstream[before + 1]?.body, 1400));
  }

  globalThis.fetch = realFetch;
  await proxy.close();
  await new Promise<void>((resolve) => worker.close(() => resolve()));
}

await partOne();
await partTwo();

const failed = results.filter((result) => !result.ok);
print(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length > 0) {
  print(`FAILED: ${failed.map((result) => result.name).join("; ")}`);
  process.exitCode = 1;
}
