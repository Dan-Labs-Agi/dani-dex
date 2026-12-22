import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { hostedFreeChatTurns, startDaniHostedProxy } from "../../../src/main/providers/dani-hosted-proxy";
import { startLocalAccountService } from "../accounts/local-account-service";

const out = resolve(import.meta.dirname, "../../../.openbot-build/free-route-live-e2e");
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const port = Number(process.env.FREE_ROUTE_ACCOUNT_PORT ?? 3917);
const service = await startLocalAccountService({ state: join(out, "account"), port });
process.env.OPENBOT_AUTH_API_URL = service.origin;
const token = await service.signIn("free-route@example.com");
const proxy = await startDaniHostedProxy({ token: () => token, port: 0 });
assert.ok(proxy);

const TOOL = {
  type: "function",
  function: {
    name: "get_order_status",
    description: "Read the status of one order.",
    parameters: { type: "object", properties: { order_id: { type: "string" } }, required: ["order_id"] },
  },
};

const toolCall = z.object({
  id: z.string(),
  type: z.literal("function"),
  function: z.object({ name: z.string(), arguments: z.string() }),
});
const assistantMessage = z.object({
  role: z.literal("assistant"),
  content: z.string().nullable(),
  tool_calls: z.array(toolCall).default([]),
});
const completion = z.object({ choices: z.array(z.object({ message: assistantMessage })).default([]) });
const modelList = z.object({ data: z.array(z.object({ id: z.string() })) });

type Message =
  | { role: "user" | "assistant"; content: string }
  | z.infer<typeof assistantMessage>
  | { role: "tool"; tool_call_id: string; content: string };

interface Row {
  step: string;
  status: number;
  ms: number;
  text: string;
  calls: number;
}
const rows: Row[] = [];

async function ask(step: string, body: { model: string; messages: Message[]; tools?: (typeof TOOL)[] }) {
  const started = performance.now();
  const response = await fetch(`${proxy?.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(230_000),
  });
  const message = completion.parse(await response.json()).choices[0]?.message;
  const text = message?.content ?? "";
  const calls = message?.tool_calls ?? [];
  const row = { step, status: response.status, ms: Math.round(performance.now() - started), text, calls: calls.length };
  rows.push(row);
  process.stdout.write(`${JSON.stringify({ ...row, text: text.slice(0, 160) })}\n`);
  return { status: response.status, text, calls, message };
}

const failures: string[] = [];
function check(name: string, passed: boolean): void {
  if (!passed) failures.push(name);
}

try {
  const ids = modelList.parse(await (await fetch(`${proxy.baseUrl}/models`)).json()).data.map((model) => model.id);
  for (const model of ids) {
    const answer = await ask(`answer ${model}`, {
      model,
      messages: [{ role: "user", content: "What is 17 + 25? Reply with the number only." }],
    });
    check(`${model} answers`, answer.status === 200 && answer.text.includes("42"));
  }

  const question: Message = {
    role: "user",
    content: "Use the tool to read the status of order A-1042 and tell me what it is.",
  };
  const first = await ask("tool call", { model: "dani-free-auto", messages: [question], tools: [TOOL] });
  const call = first.calls[0];
  check(
    "the model calls the tool",
    call?.function.name === TOOL.function.name && call.function.arguments.includes("A-1042"),
  );
  if (call && first.message) {
    const second = await ask("tool result", {
      model: "dani-free-auto",
      messages: [
        question,
        first.message,
        { role: "tool", tool_call_id: call.id, content: '{"status":"held at customs in Chennai"}' },
      ],
      tools: [TOOL],
    });
    check("the answer uses the tool result", /customs/iu.test(second.text));
  }

  const fact = "The launch code word is PELICAN-7.";
  const filler: Message[] = Array.from({ length: 6 }, (_, index): Message[] => [
    { role: "user", content: `Note ${index + 1}: ${"The meeting moved and the team agreed on it. ".repeat(38)}` },
    { role: "assistant", content: "Noted." },
  ]).flat();
  const long: Message[] = [
    { role: "user", content: fact },
    { role: "assistant", content: "Noted." },
    ...filler,
    { role: "user", content: "What is the launch code word? Reply with it only." },
  ];
  const kept = hostedFreeChatTurns(long);
  const recall = await ask("recall across a long chat", { model: "dani-free-auto", messages: long });
  check("a fact from about 10,000 characters back is kept", recall.text.includes("PELICAN-7"));
  await writeFile(
    join(out, "report.json"),
    `${JSON.stringify({ worker: "local copy of apps/dani-account", upstream: "live", keptTurns: kept.length, rows, failures }, null, 2)}\n`,
  );
} finally {
  await proxy.close();
  await service.stop();
}
process.stdout.write(failures.length === 0 ? "PASS\n" : `FAIL ${failures.join("; ")}\n`);
process.exit(failures.length === 0 ? 0 : 1);
