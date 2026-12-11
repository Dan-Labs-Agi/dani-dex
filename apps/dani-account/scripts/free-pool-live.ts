/**
 * Model 2, measured against the real routes.
 *
 *   FREEAI_KEY_1..5=... node --experimental-strip-types apps/dani-account/scripts/free-pool-live.ts
 *
 * Every key is read from the environment and never printed. The script walks the
 * five free.ai accounts one at a time, then runs the pool with the first route
 * forced to fail, then streams one answer through the pool.
 */

import { DANI_FREE_MODEL, type PoolAttempt, poolMembers, runPool } from "../src/free-pool.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const keys = [1, 2, 3, 4, 5].map((n) => process.env[`FREEAI_KEY_${n}`]?.trim()).filter(Boolean) as string[];
if (keys.length === 0) throw new Error("no keys in the environment");

const env: Record<string, string> = {};
keys.forEach((key, index) => {
  env[`FREEAI_KEY_${index + 1}`] = key;
});

const body = { messages: [{ role: "user", content: "Reply with exactly: pool-ok" }], max_tokens: 200 };

function line(label: string, attempt: PoolAttempt, extra = "") {
  console.log(
    `${label.padEnd(10)} ${attempt.memberId.padEnd(9)} ${attempt.outcome.padEnd(9)} ${String(attempt.reason ?? "-").padEnd(8)} ${String(attempt.status ?? "-").padEnd(4)} ${String(attempt.ms).padStart(6)}ms ${extra}`,
  );
}

async function eachAccount() {
  console.log("\n== 1. every free.ai account on its own ==");
  const members = poolMembers(env).filter((member) => member.id.startsWith("freeai-"));
  for (const member of members) {
    const started = Date.now();
    const run = await runPool({ members: [member], body, stream: false }, json);
    const ms = Date.now() - started;
    const payload = (await run.response.clone().json()) as { choices?: { message?: { content?: string } }[] };
    const said = payload.choices?.[0]?.message?.content?.trim() ?? "";
    line("account", run.attempts[0] ?? { memberId: member.id, outcome: "failed", ms }, `said=${JSON.stringify(said)}`);
    console.log(`${"".padEnd(10)} end-to-end ${ms}ms, status ${run.response.status}`);
  }
}

async function forcedFailure() {
  console.log("\n== 2. the pool with the first route forced to fail (a real rejected key) ==");
  const members = poolMembers(env).filter((member) => member.id.startsWith("freeai-"));
  const broken = { ...members[0], apiKey: "sk-not-a-real-key" };
  const run = await runPool({ members: [broken, ...members.slice(1)], body, stream: false }, json);
  for (const attempt of run.attempts) line("attempt", attempt);
  const payload = (await run.response.clone().json()) as Record<string, unknown>;
  console.log(`final status ${run.response.status}, model field ${JSON.stringify(payload.model)}`);
  console.log(`said ${JSON.stringify((payload as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content)}`);
}

async function rateLimited() {
  console.log("\n== 3. a rate-limited first route (simulated 429, everything after it real) ==");
  const members = poolMembers(env).filter((member) => member.id.startsWith("freeai-"));
  const first = members[0];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (String(input) === first.url && headers.get("authorization") === `Bearer ${first.apiKey}`) {
      return json({ error: { message: "rate limited" } }, 429);
    }
    return fetch(input, init);
  }) as typeof fetch;
  const run = await runPool({ members, body, stream: false, fetchImpl }, json);
  for (const attempt of run.attempts) line("attempt", attempt);
  console.log(`final status ${run.response.status}`);
}

async function streamed() {
  console.log("\n== 4. one streamed answer through the pool ==");
  const members = poolMembers(env).filter((member) => member.id.startsWith("freeai-"));
  const run = await runPool({ members, body: { ...body, stream: true }, stream: true }, json);
  for (const attempt of run.attempts) line("attempt", attempt);
  const text = await run.response.text();
  const models = [...text.matchAll(/"model":"([^"]+)"/g)].map((match) => match[1]);
  const leaked = /muse-ember|nemotron|cheaperinference|openrouter|freeai\.com|system_fingerprint|reasoning_details/i.test(text);
  console.log(`stream chunks ${text.split("\n\n").length}, model fields ${JSON.stringify([...new Set(models)])}`);
  console.log(`vendor leak in stream: ${leaked}`);
  const content = [...text.matchAll(/"content":"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]).join("");
  console.log(`said ${JSON.stringify(content.slice(0, 80))}`);
  console.log(`response model constant is ${DANI_FREE_MODEL}`);
}

async function toolCall() {
  console.log("\n== 5. a tool-calling turn through the pool (what the agent needs) ==");
  const members = poolMembers(env).filter((member) => member.id.startsWith("freeai-"));
  const run = await runPool(
    {
      members,
      stream: false,
      body: {
        messages: [
          { role: "user", content: "Use the read_file tool on package.json, then say what the name is." },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "read_file",
              description: "Read a file from the workspace",
              parameters: {
                type: "object",
                properties: { path: { type: "string" } },
                required: ["path"],
              },
            },
          },
        ],
      },
    },
    json,
  );
  for (const attempt of run.attempts) line("attempt", attempt);
  const payload = (await run.response.clone().json()) as {
    choices?: { message?: { tool_calls?: { function?: { name?: string; arguments?: string } }[]; content?: string } }[];
  };
  const message = payload.choices?.[0]?.message;
  console.log(`tool_calls ${JSON.stringify(message?.tool_calls?.[0]?.function ?? null)}`);
  console.log(`text ${JSON.stringify((message?.content ?? "").slice(0, 80))}`);
  console.log(`model field ${JSON.stringify((payload as Record<string, unknown>).model)}`);
}

await eachAccount();
await forcedFailure();
await rateLimited();
await streamed();
await toolCall();
