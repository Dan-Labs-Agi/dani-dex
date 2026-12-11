import { describe, expect, it } from "vitest";
import { DANI_FREE_MODEL } from "./free-pool";
import { mintModelToken, modelCatalog, modelChat, modelTokenRoute, readModelToken, relayUser } from "./model-relay";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const apiError = (status: number, code: string, message: string) => json({ error: { code, message } }, status);

const env = {
  MODEL_TOKEN_SECRET: "test-secret",
  FREEA_KEY_1: "key-one",
  FREEA_KEY_2: "key-two",
};

const answer = {
  id: "chatcmpl-1",
  object: "chat.completion",
  model: "muse-ember-1.1",
  provider: "Nvidia",
  system_fingerprint: "fp_abc",
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "relay-ok" } }],
  usage: { total_tokens: 4 },
};

function post(body: unknown, authorization?: string): Request {
  return new Request("https://relay.test/v1/model/chat/completions", {
    method: "POST",
    headers: authorization ? { authorization, "content-type": "application/json" } : { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const fetchOk = (async () => json(answer)) as unknown as typeof fetch;

describe("the model relay", () => {
  it("answers a signed-in caller and names only the Dani model", async () => {
    const minted = await mintModelToken("test-secret", "user-1");
    const response = await modelChat(
      post({ messages: [{ role: "user", content: "hi" }] }, `Bearer ${minted.token}`),
      env,
      null,
      { json, apiError, fetchImpl: fetchOk },
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as Record<string, unknown>;
    expect(payload.model).toBe(DANI_FREE_MODEL);
    expect(payload.provider).toBeUndefined();
    expect(JSON.stringify(payload)).not.toMatch(/muse-ember|nvidia|fp_abc/i);
  });

  it("refuses a caller with no token at all", async () => {
    const response = await modelChat(post({ messages: [{ role: "user", content: "hi" }] }), env, null, {
      json,
      apiError,
      fetchImpl: fetchOk,
    });
    expect(response.status).toBe(401);
  });

  it("refuses a token that was not minted with this secret", async () => {
    const forged = await mintModelToken("another-secret", "user-1");
    const response = await modelChat(
      post({ messages: [{ role: "user", content: "hi" }] }, `Bearer ${forged.token}`),
      env,
      null,
      { json, apiError, fetchImpl: fetchOk },
    );
    expect(response.status).toBe(401);
  });

  it("refuses an expired token", async () => {
    const minted = await mintModelToken("test-secret", "user-1", 1_000);
    expect(await readModelToken("test-secret", minted.token, 1_000 + 15 * 60 + 1)).toBeNull();
    expect(await readModelToken("test-secret", minted.token, 1_000 + 60)).toBe("user-1");
  });

  it("accepts a plain session bearer for a signed-in user", async () => {
    expect(await relayUser(env, "Bearer session-token", "user-9")).toBe("user-9");
    expect(await relayUser(env, "Bearer session-token", null)).toBeNull();
  });

  it("mints a token for a session and refuses to mint one without", async () => {
    const minted = await modelTokenRoute(env, "user-1", json);
    expect(minted.status).toBe(200);
    const body = (await minted.json()) as { token: string; model: string };
    expect(body.model).toBe(DANI_FREE_MODEL);
    expect(await readModelToken("test-secret", body.token)).toBe("user-1");
    expect((await modelTokenRoute(env, null, json)).status).toBe(401);
  });

  it("tells the app the relay is ready without naming a route", async () => {
    const catalog = modelCatalog(env) as { data: { id: string }[]; routes_ready: boolean };
    expect(catalog.routes_ready).toBe(true);
    expect(catalog.data[0].id).toBe(DANI_FREE_MODEL);
    expect(JSON.stringify(catalog)).not.toMatch(/freeai|kilo|nvidia|openrouter/i);
  });

  it("answers busy when every route in the pool is down", async () => {
    const minted = await mintModelToken("test-secret", "user-1");
    const failing = (async () => json({ error: "nope" }, 429)) as unknown as typeof fetch;
    const response = await modelChat(
      post({ messages: [{ role: "user", content: "hi" }] }, `Bearer ${minted.token}`),
      env,
      null,
      { json, apiError, fetchImpl: failing },
    );
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).not.toMatch(/freeai|kilo|429/i);
  });
});
