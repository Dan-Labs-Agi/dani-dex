// Hermes ACP smoke: managed model config -> hermes acp -> model/list-equivalent turn -> resume.
// Mirrors scripts/hermes-server-e2e.ts but runs on this box with a scratch HERMES_HOME.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LIVE = Boolean(process.env.DANI_SMOKE_BASE_URL);
const REPLY = "DANI_HERMES_SMOKE_OK";
const MODEL = process.env.DANI_SMOKE_MODEL ?? "mock-model";

// 1. Mock OpenAI-compatible server (the "upstream" behind a Dani route).
const server = LIVE ? null : Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/models")) {
      return Response.json({ object: "list", data: [{ id: MODEL, object: "model", owned_by: "smoke" }] });
    }
    if (!path.endsWith("/chat/completions")) return new Response("not found", { status: 404 });
    const body = await request.json();
    if (body.stream === true) {
      const chunk = (delta: object, finish: string | null) =>
        `data: ${JSON.stringify({ id: "smoke", object: "chat.completion.chunk", created: 1, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
      return new Response(`${chunk({ role: "assistant", content: REPLY }, null)}${chunk({}, "stop")}data: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    }
    return Response.json({
      id: "smoke", object: "chat.completion", created: 1, model: MODEL,
      choices: [{ index: 0, message: { role: "assistant", content: REPLY }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  },
});
const baseUrl = process.env.DANI_SMOKE_BASE_URL ?? `http://127.0.0.1:${server!.port}/v1`;
const apiKey = process.env.DANI_SMOKE_KEY ?? "smoke-key";

// 2. Managed model config, the exact shape the app will write.
const home = process.env.DANI_SMOKE_HOME ?? mkdtempSync(join(tmpdir(), "hermes-smoke-home-"));
mkdirSync(join(home, "managed"), { recursive: true, mode: 0o700 });
const managedMode = process.env.DANI_SMOKE_MANAGED === "1";
const modelBlock = `model:\n  provider: custom\n  base_url: ${baseUrl}\n  api_key: ${apiKey}\n  default: ${MODEL}\n`;
const extraEnv: Record<string, string> = {};
if (managedMode) {
  const managed = mkdtempSync(join(tmpdir(), "hermes-smoke-managed-"));
  mkdirSync(managed, { recursive: true, mode: 0o700 });
  writeFileSync(join(managed, "config.yaml"), `agent:\n  coding_context: focus\n  disabled_toolsets:\n    - browser\n${modelBlock}`, { mode: 0o600 });
  if (!process.env.DANI_SMOKE_HOME) writeFileSync(join(home, "config.yaml"), "# user config, no model block\n", { mode: 0o600 });
  extraEnv.HERMES_MANAGED_DIR = managed;
} else {
  writeFileSync(join(home, "config.yaml"), modelBlock, { mode: 0o600 });
}

// 3. Drive hermes acp over JSON-RPC stdio.
const child = spawn("hermes", ["acp"], {
  env: { ...process.env, HERMES_HOME: home, ...extraEnv, PATH: `${process.env.HOME}/.local/bin:${process.env.PATH}` },
  stdio: ["pipe", "pipe", "pipe"],
});
let buffer = "";
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
const notifications: any[] = [];
child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
  buffer += chunk;
  let index: number;
  while ((index = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message: any;
    try { message = JSON.parse(line); } catch { continue; }
    if (message.id !== undefined && pending.has(message.id)) {
      const entry = pending.get(message.id)!;
      pending.delete(message.id);
      message.error ? entry.reject(new Error(JSON.stringify(message.error))) : entry.resolve(message.result);
    } else if (message.method) {
      notifications.push(message);
    }
  }
});
let errBuf = ""; child.stderr.setEncoding("utf8").on("data", (d: string) => { errBuf += d; });
let nextId = 1;
const request = (method: string, params: object) =>
  new Promise<any>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error(`${method} timed out`)); } }, 90_000);
  });

try {
  const init = await request("initialize", {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    clientInfo: { name: "dani-smoke", version: "0.0.1" },
  });
  const session = await request("session/new", { cwd: home, mcpServers: [] });
  const sessionId = session.sessionId;
  const prompt = await request("session/prompt", {
    sessionId,
    prompt: [{ type: "text", text: "Reply with the test word only." }],
  });
  const texts: string[] = [];
  const walk = (value: any) => {
    if (typeof value === "string") return;
    if (Array.isArray(value)) return value.forEach(walk);
    if (value && typeof value === "object") {
      if (typeof value.text === "string") texts.push(value.text);
      Object.values(value).forEach(walk);
    }
  };
  notifications.filter((n) => n.method === "session/update").forEach((n) => walk(n.params?.update?.content));
  const text = texts.join("");
  console.log(JSON.stringify({
    agentVersion: init?.agentInfo?.version ?? null,
    sessionId,
    stopReason: prompt?.stopReason ?? null,
    replyText: text,
    ok: text.includes(REPLY) && prompt?.stopReason === "end_turn",
  }, null, 2));
} catch (error) { (globalThis as any).__errBuf = errBuf;
  console.error("SMOKE FAILED:", error); console.error("STDERR tail:", (globalThis as any).__errBuf ?? "");
  process.exitCode = 1;
} finally {
  child.kill();
  server?.stop(true);
}
