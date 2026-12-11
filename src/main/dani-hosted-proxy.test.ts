// @vitest-environment node

import { describe, expect, it } from "vitest";
import { askHostedFreeChat, hostedFreeChatTurns, startDaniHostedProxy } from "./dani-hosted-proxy";

describe("hostedFreeChatTurns", () => {
  it("keeps the user and assistant turns and drops a route's system prompt", () => {
    expect(
      hostedFreeChatTurns([
        { role: "system", content: "You are a coding agent with 40 tools." },
        { role: "user", content: "What is the capital of Japan?" },
      ]),
    ).toEqual([{ role: "user", content: "What is the capital of Japan?" }]);
  });

  it("sends only the tail of a long conversation, and it ends on the user's turn", () => {
    const messages = [{ role: "user", content: "first" }];
    for (let index = 0; index < 40; index += 1) {
      messages.push({ role: "assistant", content: `a${index}` }, { role: "user", content: `u${index}` });
    }
    const turns = hostedFreeChatTurns(messages);
    expect(turns.length).toBeLessThanOrEqual(20);
    expect(turns[turns.length - 1]).toEqual({ role: "user", content: "u39" });
  });

  it("drops a trailing assistant turn and reads parts-shaped content", () => {
    expect(
      hostedFreeChatTurns([
        { role: "user", content: [{ type: "text", text: "hello" }] },
        { role: "assistant", content: "hi" },
      ]),
    ).toEqual([{ role: "user", content: "hello" }]);
  });
});

describe("askHostedFreeChat", () => {
  it("answers with the hosted endpoint's text and sends the session token and the id it was given", async () => {
    // Assigned inside the mock, so it is read back untyped: the control-flow type of a closure-assigned local is null.
    let seen: any = null;
    const result = await askHostedFreeChat([{ role: "user", content: "Say OK." }], {
      token: () => "session-token",
      model: "dani-free",
      fetchImpl: (async (address: string, init: { headers?: Record<string, string>; body?: string }) => {
        const request: { url: string; authorization: string; body: unknown } = {
          url: address,
          authorization: String(init.headers?.authorization),
          body: JSON.parse(String(init.body)),
        };
        seen = request;
        return new Response(JSON.stringify({ text: "OK" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(result).toEqual({ text: "OK" });
    expect(seen?.url).toBe("https://auth.dani.danlab.dev/v1/free-chat");
    expect(seen?.authorization).toBe("Bearer session-token");
    // Translation happens in the handler; this function sends exactly the id it is handed.
    expect(seen?.body).toEqual({ messages: [{ role: "user", content: "Say OK." }], model: "dani-free" });
  });

  it("sends a cloud id to the pool, which needs one", async () => {
    let seen: any = null;
    const result = await askHostedFreeChat([{ role: "user", content: "Say OK." }], {
      token: () => "session-token",
      model: "dani-auto-cloud",
      fetchImpl: (async (address: string, init: { body?: string }) => {
        seen = { url: address, body: JSON.parse(String(init.body)) };
        return new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(result).toEqual({ text: "OK" });
    expect(seen?.url).toBe("https://auth.dani.danlab.dev/v1/free-pool");
    expect(seen?.body).toEqual({ messages: [{ role: "user", content: "Say OK." }], model: "dani-auto-cloud" });
  });

  it("reports a signed-out account instead of calling the endpoint", async () => {
    let called = false;
    const result = await askHostedFreeChat([{ role: "user", content: "Say OK." }], {
      token: () => null,
      fetchImpl: (async () => {
        called = true;
        return new Response("{}", { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(result).toEqual({ signedOut: true });
    expect(called).toBe(false);
  });
});

describe("startDaniHostedProxy", () => {
  it("lists the three models and answers chat completions in the OpenAI shape", async () => {
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: (async () => new Response(JSON.stringify({ text: "Tokyo." }), { status: 200 })) as unknown as typeof fetch,
    });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const models = await (await fetch(`${proxy.baseUrl}/models`)).json();
      expect(models.data.map((model: { id: string }) => model.id)).toEqual([
        "dani-auto",
        "dani-free-auto",
        "dani-free",
        "dani-free-fast",
        "dani-auto-cloud",
      ]);
      const answer = await (
        await fetch(`${proxy.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ model: "dani-free", messages: [{ role: "user", content: "Capital of Japan?" }] }),
        })
      ).json();
      expect(answer.choices[0].message).toEqual({ role: "assistant", content: "Tokyo." });
      expect(answer.model).toBe("dani-free");
    } finally {
      await proxy.close();
    }
  });

  it("leaves the model to the endpoint when the router entry is asked for", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: (async (_url: string, init: { body?: string }) => {
        sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return new Response(JSON.stringify({ text: "Tokyo." }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const answer = await (
        await fetch(`${proxy.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ model: "dani-auto", messages: [{ role: "user", content: "Capital of Japan?" }] }),
        })
      ).json();
      expect(sent[0]).not.toHaveProperty("model");
      expect(answer.model).toBe("dani-auto");
      expect(answer.choices[0].message.content).toBe("Tokyo.");
    } finally {
      await proxy.close();
    }
  });


  it("sends Model 1 to the fast model the endpoint serves", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: (async (_url: string, init: { body?: string }) => {
        sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return new Response(JSON.stringify({ text: "pong" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free-auto", messages: [{ role: "user", content: "ping" }] }),
      });
      expect(response.status).toBe(200);
      expect(sent[0]).toMatchObject({ model: "dani-free-fast" });
      const answer = (await response.json()) as { model: string; choices: { message: { content: string } }[] };
      expect(answer.model).toBe("dani-free-auto");
      expect(answer.choices[0]?.message.content).toBe("pong");
    } finally {
      await proxy.close();
    }
  });

  it("keeps an upstream refusal as itself instead of calling it busy", async () => {
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: (async () => new Response("{}", { status: 400 })) as unknown as typeof fetch,
    });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free", messages: [{ role: "user", content: "ping" }] }),
      });
      expect(response.status).toBe(400);
      const body = (await response.json()) as { error: { message: string } };
      expect(body.error.message).not.toContain("busy");
    } finally {
      await proxy.close();
    }
  });

  it("sends Model 2 to the deep model the endpoint serves, not to the missing pool route", async () => {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: (async (url: string, init: { body?: string }) => {
        sent.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
        return new Response(JSON.stringify({ text: "Paris" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-auto-cloud", messages: [{ role: "user", content: "Capital?" }] }),
      });
      expect(response.status).toBe(200);
      expect(sent[0]?.url).toBe("https://auth.dani.danlab.dev/v1/free-chat");
      expect(sent[0]?.body).toMatchObject({ model: "dani-auto" });
    } finally {
      await proxy.close();
    }
  });

  it("answers a missing cloud route with 404 rather than busy", async () => {
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch,
    });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free-cloud", messages: [{ role: "user", content: "ping" }] }),
      });
      expect(response.status).toBe(404);
      const body = (await response.json()) as { error: { message: string } };
      expect(body.error.message).not.toContain("busy");
    } finally {
      await proxy.close();
    }
  });

  it("answers 401 when the account is signed out, so the app can say so", async () => {
    const proxy = await startDaniHostedProxy({ token: () => null, port: 0 });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }),
      });
      expect(response.status).toBe(401);
    } finally {
      await proxy.close();
    }
  });
});
