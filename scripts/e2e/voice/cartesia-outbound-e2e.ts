import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Effect } from "effect";
import { getCartesiaCallBatch, queueCartesiaCall } from "../../../src/main/voice/cartesia-telephony";

const credentials = { apiKey: "test-only", agentId: "agent_test", fromNumberId: "ap_test" };
const request = { phoneNumber: "+12025550123", goal: "Confirm a test appointment", approved: true } as const;
const seen: { url: string; method: string; body: string | null }[] = [];
const fetcher = async (url: string, init: RequestInit) => {
  assert.equal(new Headers(init.headers).get("X-API-Key"), credentials.apiKey);
  assert.equal(new Headers(init.headers).get("Cartesia-Version"), "2026-08-14");
  seen.push({ url, method: init.method ?? "GET", body: typeof init.body === "string" ? init.body : null });
  return Response.json({
    id: "acb_test",
    status: init.method === "POST" ? "pending" : "completed",
    total_calls_finished: init.method === "POST" ? 0 : 1,
    recipients:
      init.method === "POST"
        ? undefined
        : [{ status: "completed", agent_call_id: "ac_test", end_reason: "agent_hangup" }],
  });
};
const batch = await Effect.runPromise(queueCartesiaCall(credentials, request, fetcher));
assert.equal(batch.status, "pending");
assert.equal(seen[0]?.url, "https://api.cartesia.ai/agents/calls/batches");
assert.deepEqual(JSON.parse(seen[0]?.body ?? "null"), {
  name: "Dani Dex call",
  agent_id: "agent_test",
  from_number_id: "ap_test",
  recipients: [{ to_number: request.phoneNumber, dynamic_variables: { call_goal: request.goal } }],
  target_concurrency_limit: 1,
  ringing_timeout_seconds: 30,
  max_call_duration_minutes: 5,
});
const finished = await Effect.runPromise(getCartesiaCallBatch(credentials, batch.id, fetcher));
assert.equal(finished.total_calls_finished, 1);
assert.equal(finished.recipients?.[0]?.agent_call_id, "ac_test");
assert.equal(seen[1]?.url, "https://api.cartesia.ai/agents/calls/batches/acb_test");
const invalid = await Effect.runPromise(
  Effect.result(queueCartesiaCall(credentials, { ...request, phoneNumber: "not a number" }, fetcher)),
);
assert.equal(invalid._tag, "Failure");
assert.equal(seen.length, 2);
const failure = await Effect.runPromise(
  Effect.result(queueCartesiaCall(credentials, request, async () => new Response("secret response", { status: 403 }))),
);
assert.equal(failure._tag, "Failure");
assert.ok(!JSON.stringify(failure).includes("secret response"));
const directory = resolve(import.meta.dirname, "../../../.dani-build");
await mkdir(directory, { recursive: true });
await writeFile(
  resolve(directory, "cartesia-outbound-e2e.json"),
  JSON.stringify(
    { passed: true, network: "simulated", calls: seen.length, invalidRejected: true, errorBodyRedacted: true },
    null,
    2,
  ),
);
process.stdout.write("Cartesia outbound adapter: simulated queue, status, and rejection paths passed.\n");
