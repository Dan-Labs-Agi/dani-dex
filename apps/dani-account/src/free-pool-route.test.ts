import { describe, expect, it } from "vitest";
import { DANI_FREE_MODEL } from "./free-pool";
import { type FreePoolEnv, freePoolRoute } from "./free-pool-route";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const apiError = (status: number, code: string, message: string) => json({ error: { code, message } }, status);

function fakeDb(used: number | null, throws = false): FreePoolEnv["DB"] {
  const db = {
    prepare: () => ({
      bind: () => ({
        first: async () => {
          if (throws) throw new Error("no such table");
          return used === null ? null : { used };
        },
      }),
    }),
  };
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: the fake implements only the counter query.
  return db as unknown as FreePoolEnv["DB"];
}

const env = (used: number | null = 1, throws = false): FreePoolEnv => ({
  DB: fakeDb(used, throws),
  FREEA_KEY_1: "key-one",
  FREEA_KEY_2: "key-two",
});

const upstream = {
  id: "chatcmpl-1",
  object: "chat.completion",
  model: "muse-ember-1.1",
  provider: "Nvidia",
  system_fingerprint: "fp_abc",
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "ready" } }],
  usage: { total_tokens: 4, cost: 0 },
};

const proxyBody = JSON.stringify({ messages: [{ role: "user", content: "say ready" }], model: "dani-auto" });

function request(body: string = proxyBody): Request {
  return new Request("https://auth.test/v1/free-pool", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer session-token" },
    body,
  });
}

const answering = Object.assign(async () => json(upstream), { preconnect: () => {} });

const deps = (fetchImpl: typeof fetch) => ({ fetchImpl, cooldowns: new Map<string, number>() });

describe("POST /v1/free-pool, the call the app's proxy makes", () => {
  it("returns an action-only reply instead of calling it empty", async () => {
    const toolCall = { id: "call-1", type: "function", function: { name: "get_version", arguments: "{}" } };
    const body = JSON.stringify({
      messages: [{ role: "user", content: "get the version" }],
      tools: [{ type: "function", function: { name: "get_version", parameters: { type: "object" } } }],
    });
    let calls = 0;
    const actionOnly = Object.assign(
      async () => {
        calls += 1;
        return json({
          ...upstream,
          choices: [
            {
              index: 0,
              finish_reason: "tool_calls",
              message: { role: "assistant", content: null, tool_calls: [toolCall] },
            },
          ],
        });
      },
      { preconnect: () => {} },
    );
    const response = await freePoolRoute(request(body), env(), "user-1", json, apiError, deps(actionOnly));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      text: "",
      model: DANI_FREE_MODEL,
      finish_reason: "tool_calls",
      tool_calls: [toolCall],
    });
    expect(calls).toBe(1);
  });
  it("answers a session with text and names only the Dani model", async () => {
    const response = await freePoolRoute(request(), env(), "user-1", json, apiError, deps(answering));
    expect(response.status).toBe(200);
    const payload = await response.json<{ text: string; model: string }>();
    expect(payload.text).toBe("ready");
    expect(payload.model).toBe(DANI_FREE_MODEL);
    const text = JSON.stringify(payload);
    expect(text).not.toMatch(/muse-ember|nvidia|fp_abc|provider|cost|chatcmpl/i);
    expect(Object.keys(payload).sort()).toEqual(["model", "text"]);
  });

  it("accepts a session bearer alone: the proxy sends no other credential", async () => {
    const response = await freePoolRoute(request(), env(), "user-1", json, apiError, deps(answering));
    expect(response.status).toBe(200);
  });

  it("refuses a request with no session", async () => {
    const response = await freePoolRoute(request(), env(), null, json, apiError, deps(answering));
    expect(response.status).toBe(401);
  });

  it("refuses a body with no messages", async () => {
    const body = JSON.stringify({ model: "dani-auto" });
    const response = await freePoolRoute(request(body), env(), "user-1", json, apiError, deps(answering));
    expect(response.status).toBe(400);
  });

  it("serves past the cap when the counter cannot be read", async () => {
    const response = await freePoolRoute(request(), env(9999, true), "user-1", json, apiError, {
      fetchImpl: answering,
    });
    expect(response.status).toBe(200);
  });

  it("stops at the daily allowance", async () => {
    const response = await freePoolRoute(request(), env(301), "user-1", json, apiError, deps(answering));
    expect(response.status).toBe(429);
    expect(await response.text()).not.toMatch(/freeai|kilo|nvidia/i);
  });

  it("answers busy without naming a route when every account is down", async () => {
    const failing = Object.assign(async () => json({ error: "nope" }, 429), { preconnect: () => {} });
    const response = await freePoolRoute(request(), env(), "user-1", json, apiError, deps(failing));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/freeai|kilo|nvidia|429/i);
  });

  it("falls to the second account when the first one fails", async () => {
    let calls = 0;
    const flaky = Object.assign(
      async () => {
        calls += 1;
        return calls === 1 ? json({ error: "busy" }, 500) : json(upstream);
      },
      { preconnect: () => {} },
    );
    const response = await freePoolRoute(request(), env(), "user-1", json, apiError, deps(flaky));
    expect(response.status).toBe(200);
    expect((await response.json<{ text: string }>()).text).toBe("ready");
    expect(calls).toBe(2);
  });
});
