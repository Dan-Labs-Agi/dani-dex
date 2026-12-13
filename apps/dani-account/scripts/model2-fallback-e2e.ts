import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getPlatformProxy } from "wrangler";
import worker, { type Env } from "../src/index";

const platform = await getPlatformProxy<Env>({
  configPath: resolve(import.meta.dir, "../wrangler.toml"),
  envFiles: [],
  persist: false,
});
const accountKeys = ["stub-account-1", "stub-account-2", "stub-account-3", "stub-account-4", "stub-account-5"];
const attempts: { account: number | null; status: number }[] = [];
const realFetch = globalThis.fetch;
const legacy = process.argv.includes("--legacy");

try {
  const { DB } = platform.env;
  const token = "stub-session";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Buffer.from(digest).toString("base64url");
  await DB.prepare("CREATE TABLE sessions (token_hash TEXT, expires_at INTEGER, user_id TEXT)").run();
  await DB.prepare(
    "CREATE TABLE free_pool_usage (day TEXT, user_id TEXT, used INTEGER, PRIMARY KEY (day, user_id))",
  ).run();
  await DB.prepare("INSERT INTO sessions (token_hash, expires_at, user_id) VALUES (?, ?, ?)")
    .bind(tokenHash, Math.floor(Date.now() / 1000) + 60, "stub-user")
    .run();

  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const host = new URL(input instanceof Request ? input.url : input).hostname;
      if (host === "127.0.0.1" || host === "localhost") return realFetch(input, init);
      const auth = new Headers(init?.headers).get("authorization");
      const index = accountKeys.findIndex((key) => auth === `Bearer ${key}`);
      const account = index === -1 ? null : index + 1;
      const status = account === 2 ? 200 : 503;
      attempts.push({ account, status });
      return status === 200
        ? Response.json({ choices: [{ message: { role: "assistant", content: "ready" } }] })
        : new Response(null, { status });
    },
    { preconnect: realFetch.preconnect },
  );

  const response = await worker.fetch(
    new Request(legacy ? "https://auth.test/v1/free-chat" : "https://auth.test/v1/free-pool", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        model: legacy ? "dani-auto" : "dani-auto-cloud",
        messages: [{ role: "user", content: "Say ready." }],
      }),
    }),
    {
      ...platform.env,
      FREEA_KEY_1: accountKeys[0],
      FREEA_KEY_2: accountKeys[1],
      FREEA_KEY_3: accountKeys[2],
      FREEA_KEY_4: accountKeys[3],
      FREEA_KEY_5: accountKeys[4],
    },
  );
  const body = await response.json();
  const report = JSON.stringify({ route: legacy ? "free-chat" : "free-pool", attempts, status: response.status, body });
  const out = resolve(import.meta.dir, "../../../.openbot-build");
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, legacy ? "model2-fallback-legacy-e2e.json" : "model2-fallback-e2e.json"), `${report}\n`);
  console.log(report);
  assert.equal(response.status, 200);
  assert.deepEqual(body, { text: "ready", model: "dani-free" });
  assert.deepEqual(attempts, [
    { account: 1, status: 503 },
    { account: 2, status: 200 },
  ]);
} finally {
  globalThis.fetch = realFetch;
  await platform.dispose();
}
