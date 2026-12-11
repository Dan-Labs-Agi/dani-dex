import { afterEach, describe, expect, it, vi } from "vitest";
import { freeChat } from "./freechat";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const apiError = (status: number, code: string, message: string) => json({ error: { code, message } }, status);

function request(body: unknown): Request {
  return new Request("https://auth.dani.danlab.dev/v1/free-chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const ask = (body: unknown) => freeChat(request(body), json, apiError);

function gateway(answers: Record<string, string | null>) {
  const calls: { model: string; messages: { role: string; content: string }[] }[] = [];
  const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(String(init.body)) as { model: string; messages: { role: string; content: string }[] };
    calls.push(sent);
    const text = answers[sent.model];
    if (!text) return new Response("upstream error", { status: 500 });
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: text } }] }), {
      status: 200,
    });
  });
  vi.stubGlobal("fetch", fetchImpl);
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("freeChat pinning", () => {
  it("sends the fast model to the fast upstream and returns our identifier", async () => {
    const calls = gateway({ "nvidia/nemotron-3.5-lightning:free": "quick answer" });
    const body = await (await ask({ model: "dani-free-fast", messages: [{ role: "user", content: "hi" }] })).json();
    expect(calls).toHaveLength(1);
    expect(body).toEqual({ text: "quick answer", model: "dani-free-fast" });
  });

  it("sends the deeper model to the deeper upstream and returns our identifier", async () => {
    const calls = gateway({ "nvidia/nemotron-3-ultra-550b-a55b:free": "considered answer" });
    const body = await (await ask({ model: "dani-free", messages: [{ role: "user", content: "hi" }] })).json();
    expect(calls.map((call) => call.model)).toEqual(["nvidia/nemotron-3-ultra-550b-a55b:free"]);
    expect(body).toEqual({ text: "considered answer", model: "dani-free" });
  });

  it("does not fall back to the other model when a pinned model fails", async () => {
    const calls = gateway({ "nvidia/nemotron-3-ultra-550b-a55b:free": "would be the wrong model" });
    const response = await ask({ model: "dani-free-fast", messages: [{ role: "user", content: "hi" }] });
    expect(response.status).toBe(503);
    expect(calls.map((call) => call.model)).toEqual(["nvidia/nemotron-3.5-lightning:free"]);
  });

  it("refuses a model we do not serve, and names only ours", async () => {
    const calls = gateway({});
    const response = await ask({ model: "nvidia/nemotron-3-ultra-550b-a55b:free", messages: [{ role: "user", content: "hi" }] });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_model", message: "Pick a model: dani-free or dani-free-fast." },
    });
    expect(calls).toHaveLength(0);
  });

  it("tries both models when the request pins none, and reports which answered", async () => {
    const calls = gateway({ "nvidia/nemotron-3.5-lightning:free": "second answered" });
    const body = await (await ask({ messages: [{ role: "user", content: "hi" }] })).json();
    expect(calls.map((call) => call.model)).toEqual([
      "nvidia/nemotron-3-ultra-550b-a55b:free",
      "nvidia/nemotron-3.5-lightning:free",
    ]);
    expect(body).toEqual({ text: "second answered", model: "dani-free-fast" });
  });

  it("never names an upstream vendor or model in what it returns", async () => {
    const calls = gateway({
      "nvidia/nemotron-3.5-lightning:free": "answer",
      "nvidia/nemotron-3-ultra-550b-a55b:free": "answer",
    });
    for (const body of [{ model: "dani-free" }, { model: "dani-free-fast" }, {}]) {
      const response = await ask({ ...body, messages: [{ role: "user", content: "hi" }] });
      const text = JSON.stringify(await response.json());
      expect(text).not.toMatch(/nvidia|nemotron|openrouter|vllm|kilo|system_fingerprint|free_ai_usage/iu);
    }
    expect(calls.length).toBeGreaterThan(0);
  });
});
