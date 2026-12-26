import { connect, type Socket } from "node:net";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import type { DynamicRecord } from "@dani-dex/contracts/runtime-values";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";

const requestLine = z.object({ id: z.number().optional(), method: z.string().optional(), params: z.unknown() });
const mcpServer = z.object({
  name: z.string(),
  command: z.string(),
  args: z.array(z.string()),
  env: z.array(z.object({ name: z.string(), value: z.string() })),
});
const newSession = z.object({ mcpServers: z.array(z.unknown()) });
const prompt = z.object({ sessionId: z.string(), prompt: z.array(z.object({ text: z.string().optional() })) });
const cancel = z.object({ sessionId: z.string() });
const command = z.object({
  id: z.number(),
  server: z.string().optional(),
  tool: z.string().optional(),
  args: z.record(z.string(), z.unknown()).optional(),
});

interface AgentSession {
  servers: z.infer<typeof mcpServer>[];
  clients: Map<string, Promise<Client>>;
  end: ((stopReason: "end_turn" | "cancelled") => void) | null;
}

const controlAddress = process.argv[2] ?? "";
const sessions = new Map<string, AgentSession>();

readLines(process.stdin, (line) => {
  const { id, method, params } = requestLine.parse(JSON.parse(line));
  if (method === "session/cancel") sessions.get(cancel.parse(params).sessionId)?.end?.("cancelled");
  if (id === undefined || method === undefined) return;
  if (method === "initialize") {
    const agentInfo = { name: "agent-cursors-check", version: "1.0.0" };
    return answer(id, { protocolVersion: 1, agentInfo, agentCapabilities: {} });
  }
  if (method === "session/new") {
    const sessionId = `session-${sessions.size + 1}`;
    const servers = newSession.parse(params).mcpServers.flatMap((server) => mcpServer.safeParse(server).data ?? []);
    sessions.set(sessionId, { servers, clients: new Map(), end: null });
    return answer(id, { sessionId });
  }
  if (method === "session/prompt") {
    const { sessionId, prompt: parts } = prompt.parse(params);
    const session = sessions.get(sessionId);
    if (session)
      return runTurn(session, parts.map(({ text }) => text ?? "").join("\n"), (stopReason) => {
        const update = { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "The turn ended." } };
        write({ method: "session/update", params: { sessionId, update } });
        answer(id, { stopReason });
      });
  }
  answer(id, {});
});

function runTurn(session: AgentSession, text: string, ended: (stopReason: string) => void): void {
  const control = connect(controlAddress);
  session.end = (stopReason) => {
    session.end = null;
    control.destroy();
    ended(stopReason);
  };
  control.on("error", () => session.end?.("end_turn"));
  const name = [...text.matchAll(/cursor check for (\w+)/gu)].at(-1)?.[1] ?? "";
  send(control, { name, servers: session.servers });
  readLines(control, (line) => {
    const { id, server, tool, args = {} } = command.parse(JSON.parse(line));
    if (!server || !tool) return session.end?.("end_turn");
    void clientOf(session, server)
      .then((client) => client.callTool({ name: tool, arguments: args }))
      .then(
        (result) => send(control, { id, result }),
        (error: unknown) => send(control, { id, error: String(error) }),
      );
  });
}

function clientOf(session: AgentSession, name: string): Promise<Client> {
  const known = session.clients.get(name);
  if (known) return known;
  const opened = openClient(session, name);
  session.clients.set(name, opened);
  return opened;
}

async function openClient(session: AgentSession, name: string): Promise<Client> {
  const server = session.servers.find((candidate) => candidate.name === name);
  if (!server) throw new Error(`This agent has no ${name} server.`);
  const env = {
    ...getDefaultEnvironment(),
    ...Object.fromEntries(server.env.map((entry) => [entry.name, entry.value])),
  };
  const client = new Client({ name: "agent-cursors-check", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: server.command, args: server.args, env, stderr: "ignore" }));
  return client;
}

function answer(id: number, result: unknown): void {
  write({ id, result });
}

function write(message: DynamicRecord): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
}

function send(socket: Socket, message: unknown): void {
  if (!socket.destroyed) socket.write(`${JSON.stringify(message)}\n`);
}

function readLines(input: Readable, read: (line: string) => void): void {
  createInterface({ input }).on("line", (line) => {
    if (line.trim()) read(line);
  });
}
