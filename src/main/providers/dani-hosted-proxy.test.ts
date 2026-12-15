// @vitest-environment node

import { routeCarriesTools } from "@openbot/contracts/ipc";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { describe, expect, it, vi } from "vitest";
import {
  askHostedFreeChat,
  assertHostedTools,
  hostedFreeChatTurns,
  hostedTools,
  startDaniHostedProxy,
  whenModelRouteIdle,
} from "./dani-hosted-proxy";

function mockFetch(impl: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>): typeof fetch {
  return Object.assign(impl, { preconnect: vi.fn<typeof fetch.preconnect>() });
}

function wireObject(value: unknown) {
  if (!isDynamicRecord(value)) throw new Error("Expected an object on the wire.");
  return value;
}

function sentBody(init: RequestInit | undefined) {
  return wireObject(JSON.parse(String(init?.body)));
}

function wireObjects(value: unknown) {
  if (!Array.isArray(value)) throw new Error("Expected an array on the wire.");
  return value.map(wireObject);
}

async function errorMessage(response: Response): Promise<string> {
  const message = wireObject(wireObject(await response.json()).error).message;
  if (typeof message !== "string") throw new Error("Expected an error message on the wire.");
  return message;
}

describe("askHostedFreeChat retries", () => {
  it("retries a busy route and answers when the next attempt succeeds", async () => {
    const calls: string[] = [];
    const result = await askHostedFreeChat([{ role: "user", content: "Name a city." }], {
      token: () => "session-token",
      fetchImpl: mockFetch(async () => {
        calls.push("call");
        return calls.length < 3
          ? new Response("{}", { status: 503 })
          : new Response(JSON.stringify({ text: "Kyoto." }), { status: 200 });
      }),
    });
    expect(result).toEqual({ text: "Kyoto." });
    expect(calls).toHaveLength(3);
  });

  it("gives up as busy only after every attempt fails", async () => {
    let calls = 0;
    const result = await askHostedFreeChat([{ role: "user", content: "Name a city." }], {
      token: () => "session-token",
      fetchImpl: mockFetch(async () => {
        calls += 1;
        return new Response("{}", { status: 503 });
      }),
    });
    expect(calls).toBe(3);
    expect(result).toEqual({ busy: true });
  });

  it("falls back to the other pool when the first route stays busy", async () => {
    const seen: string[] = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: mockFetch(async (address) => {
        const url = String(address);
        seen.push(url);
        return url.includes("free-chat")
          ? new Response("{}", { status: 503 })
          : new Response(JSON.stringify({ text: "Osaka." }), { status: 200 });
      }),
    });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free-auto", messages: [{ role: "user", content: "Name a city." }] }),
      });
      expect(response.status).toBe(200);
      const answer = wireObject(await response.json());
      expect(wireObjects(answer.choices)[0]).toMatchObject({ message: { content: "Osaka." } });
      expect(seen.filter((url) => url.includes("free-chat"))).toHaveLength(3);
      expect(seen.at(-1)?.includes("free-chat")).toBe(false);
    } finally {
      await proxy.close();
    }
  });

  it("does not retry a refusal the person has to fix", async () => {
    let calls = 0;
    const result = await askHostedFreeChat([{ role: "user", content: "Name a city." }], {
      token: () => "session-token",
      fetchImpl: mockFetch(async () => {
        calls += 1;
        return new Response("{}", { status: 400 });
      }),
    });
    expect(calls).toBe(1);
    expect(result).toEqual({ refused: 400 });
  });
});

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

  it("keeps screenshots in tool results without charging them to the text budget", () => {
    const content = [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${"abcd".repeat(3_000)}` } }];
    const call = { id: "capture", type: "function", function: { name: "screenshot", arguments: "{}" } };
    const messages = [
      { role: "user", content: "See the screenshot." },
      { role: "assistant", content: "", tool_calls: [call] },
      { role: "tool", content, tool_call_id: "capture" },
    ];
    expect(hostedFreeChatTurns(messages)).toEqual(messages);
  });
});

describe("askHostedFreeChat", () => {
  it("answers with the hosted endpoint's text and sends the session token and the id it was given", async () => {
    const seen: { url: string; authorization: string; body: ReturnType<typeof sentBody> }[] = [];
    const result = await askHostedFreeChat([{ role: "user", content: "Say OK." }], {
      token: () => "session-token",
      model: "dani-free",
      fetchImpl: mockFetch(async (address, init) => {
        seen.push({
          url: String(address),
          authorization: new Headers(init?.headers).get("authorization") ?? "",
          body: sentBody(init),
        });
        return new Response(JSON.stringify({ text: "OK" }), { status: 200 });
      }),
    });
    expect(result).toEqual({ text: "OK" });
    expect(seen[0]?.url).toBe("https://auth.dani.danlab.dev/v1/free-chat");
    expect(seen[0]?.authorization).toBe("Bearer session-token");
    // Translation happens in the handler; this function sends exactly the id it is handed.
    expect(seen[0]?.body).toEqual({ messages: [{ role: "user", content: "Say OK." }], model: "dani-free" });
  });

  it("sends a cloud id to the pool, which needs one", async () => {
    const seen: { url: string; body: ReturnType<typeof sentBody> }[] = [];
    const result = await askHostedFreeChat([{ role: "user", content: "Say OK." }], {
      token: () => "session-token",
      model: "dani-auto-cloud",
      fetchImpl: mockFetch(async (address, init) => {
        seen.push({ url: String(address), body: sentBody(init) });
        return new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
      }),
    });
    expect(result).toEqual({ text: "OK" });
    expect(seen[0]?.url).toBe("https://auth.dani.danlab.dev/v1/free-pool");
    expect(seen[0]?.body).toEqual({ messages: [{ role: "user", content: "Say OK." }], model: "dani-auto-cloud" });
  });

  it("reports a signed-out account instead of calling the endpoint", async () => {
    let called = false;
    const result = await askHostedFreeChat([{ role: "user", content: "Say OK." }], {
      token: () => null,
      fetchImpl: mockFetch(async () => {
        called = true;
        return new Response("{}", { status: 200 });
      }),
    });
    expect(result).toEqual({ signedOut: true });
    expect(called).toBe(false);
  });
});

describe("startDaniHostedProxy", () => {
  it.each(["dani-free-auto", "dani-auto-cloud"])("keeps a screenshot and tool instructions for %s", async (model) => {
    const image = {
      type: "image_url",
      image_url: {
        url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTBoAAAAASUVORK5CYII=",
      },
    };
    const sent: unknown[] = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: async (_input, init) => {
        sent.push(JSON.parse(String(init?.body)));
        return Response.json({ text: "OK" });
      },
    });
    if (!proxy) throw new Error("Proxy did not start");
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "Use the screenshot." },
            { role: "user", content: [image] },
          ],
          tools: [{ type: "function", function: { name: "screenshot", parameters: { type: "object" } } }],
        }),
      });
      expect(response.status).toBe(200);
      expect(sent[0]).toMatchObject({
        messages: [{ role: "user", content: [{ type: "text", text: "Use the screenshot." }, image] }],
      });
    } finally {
      await proxy.close();
    }
  });

  it("answers for the process-wide route, and for no route at all", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    expect(await whenModelRouteIdle(10)).toBe(true);
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: async () => {
        await gate;
        return Response.json({ text: "OK" });
      },
    });
    if (!proxy) throw new Error("Proxy did not start");
    try {
      const pending = fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free-auto", messages: [{ role: "user", content: "Say OK." }] }),
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(await whenModelRouteIdle(10)).toBe(false);
      release?.();
      await pending;
      expect(await whenModelRouteIdle(500)).toBe(true);
    } finally {
      await proxy.close();
    }
  });

  it("counts the requests it has taken until they are answered", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: async () => {
        await gate;
        return Response.json({ text: "OK" });
      },
    });
    if (!proxy) throw new Error("Proxy did not start");
    try {
      expect(proxy.inFlight()).toBe(0);
      const pending = fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free-auto", messages: [{ role: "user", content: "Say OK." }] }),
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(proxy.inFlight()).toBe(1);
      expect(await proxy.whenIdle(10)).toBe(false);
      release?.();
      await pending;
      expect(proxy.inFlight()).toBe(0);
      expect(await proxy.whenIdle(500)).toBe(true);
    } finally {
      await proxy.close();
    }
  });

  it("keeps answering after a caller hangs up before the answer", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          await gate;
          return Response.json({ text: "late" });
        }
        return Response.json({ text: "OK" });
      },
    });
    if (!proxy) throw new Error("Proxy did not start");
    try {
      const controller = new AbortController();
      const abandoned = fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free-auto", messages: [{ role: "user", content: "Say OK." }] }),
        signal: controller.signal,
      }).catch(() => null);
      // Wait for the proxy to take the request rather than for a fixed pause to pass.
      await vi.waitFor(() => expect(calls).toBe(1));
      controller.abort();
      await abandoned;
      // The answer for the caller that left must not take the route down with it.
      release?.();
      const after = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "dani-free-auto", messages: [{ role: "user", content: "Say OK." }] }),
      });
      expect(after.status).toBe(200);
      expect(await after.json()).toMatchObject({ choices: [{ message: { content: "OK" } }] });
    } finally {
      await proxy.close();
    }
  });

  it("lists the three models and answers chat completions in the OpenAI shape", async () => {
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: mockFetch(async () => new Response(JSON.stringify({ text: "Tokyo." }), { status: 200 })),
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
    const sent: Array<ReturnType<typeof sentBody>> = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: mockFetch(async (_url, init) => {
        sent.push(sentBody(init));
        return new Response(JSON.stringify({ text: "Tokyo." }), { status: 200 });
      }),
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
    const sent: Array<ReturnType<typeof sentBody>> = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: mockFetch(async (_url, init) => {
        sent.push(sentBody(init));
        return new Response(JSON.stringify({ text: "pong" }), { status: 200 });
      }),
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
      const answer = wireObject(await response.json());
      expect(answer.model).toBe("dani-free-auto");
      expect(wireObject(wireObjects(answer.choices)[0]?.message).content).toBe("pong");
    } finally {
      await proxy.close();
    }
  });

  it("keeps an upstream refusal as itself instead of calling it busy", async () => {
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: mockFetch(async () => new Response("{}", { status: 400 })),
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
      expect(await errorMessage(response)).not.toContain("busy");
    } finally {
      await proxy.close();
    }
  });

  it("sends Model 2 to the deep model the endpoint serves, not to the missing pool route", async () => {
    const sent: Array<{ url: string; body: ReturnType<typeof sentBody> }> = [];
    const proxy = await startDaniHostedProxy({
      token: () => "session-token",
      port: 0,
      fetchImpl: mockFetch(async (url, init) => {
        sent.push({ url: String(url), body: sentBody(init) });
        return new Response(JSON.stringify({ text: "Paris" }), { status: 200 });
      }),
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
      fetchImpl: mockFetch(async () => new Response("{}", { status: 404 })),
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
      expect(await errorMessage(response)).not.toContain("busy");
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

describe("tools on the hosted route", () => {
  const TOOLS = [
    {
      type: "function",
      function: {
        name: "get_app_version",
        description: "Read the installed app's version.",
        parameters: { type: "object", properties: {} },
      },
    },
  ];
  const CALL = { id: "call_1", type: "function", function: { name: "get_app_version", arguments: "{}" } };

  it("sends the schema to the endpoint and answers with the call it made", async () => {
    const sent: ReturnType<typeof sentBody>[] = [];
    const result = await askHostedFreeChat(
      [
        { role: "system", content: "You are Dani, a desktop agent." },
        { role: "user", content: "Which version is installed?" },
      ],
      {
        token: () => "session-token",
        model: "dani-free",
        tools: TOOLS,
        toolChoice: "auto",
        fetchImpl: mockFetch(async (_url, init) => {
          sent.push(sentBody(init));
          return new Response(
            JSON.stringify({ text: "", model: "dani-free", finish_reason: "tool_calls", tool_calls: [CALL] }),
            { status: 200 },
          );
        }),
      },
    );
    expect(sent[0]?.tools).toEqual(TOOLS);
    expect(sent[0]?.tool_choice).toBe("auto");
    // The route refuses a system message next to tools, so the instructions ride in the user turn.
    const messages = wireObjects(sent[0]?.messages);
    const firstTurn = messages[0];
    expect(firstTurn?.role).toBe("user");
    expect(firstTurn?.content).toContain("You are Dani, a desktop agent.");
    expect(firstTurn?.content).toContain("Which version is installed?");
    expect(messages.some((m) => m.role === "system")).toBe(false);
    expect(result).toEqual({ text: "", toolCalls: [CALL] });
  });

  it("keeps the route's system prompt when the route carries no tools", async () => {
    const sent: ReturnType<typeof sentBody>[] = [];
    await askHostedFreeChat(
      [
        { role: "system", content: "You are Dani." },
        { role: "user", content: "Hello." },
      ],
      {
        token: () => "session-token",
        fetchImpl: mockFetch(async (_url, init) => {
          sent.push(sentBody(init));
          return new Response(JSON.stringify({ text: "Hi." }), { status: 200 });
        }),
      },
    );
    expect(sent[0]?.messages).toEqual([
      { role: "system", content: "You are Dani." },
      { role: "user", content: "Hello." },
    ]);
    expect(sent[0]?.tools).toBeUndefined();
  });

  it("keeps a tool result with the assistant turn that asked for it", () => {
    const longArguments = "y".repeat(4_000);
    const turns = hostedFreeChatTurns([
      { role: "user", content: "x".repeat(100) },
      {
        role: "assistant",
        content: "",
        tool_calls: [
          { id: "a", type: "function", function: { name: "first", arguments: longArguments } },
          { id: "b", type: "function", function: { name: "second", arguments: longArguments } },
        ],
      },
      { role: "tool", tool_call_id: "a", content: "z".repeat(4_000) },
      { role: "tool", tool_call_id: "b", content: "z".repeat(4_000) },
    ]);
    expect(turns[0]?.role).toBe("assistant");
    expect(turns).toHaveLength(3);
  });

  it("caps a long set at the 100 the route takes and keeps the core tools", () => {
    const many = Array.from({ length: 150 }, (_, i) => ({
      type: "function",
      function: { name: `tool_${i}`, parameters: { type: "object", properties: {} } },
    }));
    const core = { type: "function", function: { name: "read_file", parameters: { type: "object", properties: {} } } };
    const tools = hostedTools([...many, core]) ?? [];
    expect(tools).toHaveLength(100);
    expect(JSON.stringify(tools[0])).toContain('"name":"read_file"');
    expect(() => assertHostedTools(tools)).not.toThrow();
    // A regression that lets a longer set through fails here rather than at the route.
    expect(() => assertHostedTools([...tools, core])).toThrow(/at most 100 tools/);
  });

  it("keeps the Hermes discovery and invocation tools when the schema byte budget is full", () => {
    const names = ["tool_search", "tool_describe", "tool_call"];
    const tool = (name: string, description = "") => ({
      type: "function",
      function: { name, description, parameters: { type: "object", properties: {} } },
    });
    const ordinary = Array.from({ length: 16 }, (_, index) => tool(`ordinary_${index}`, "x".repeat(2_000)));
    const kept = hostedTools([...ordinary, ...names.map((name) => tool(name))]) ?? [];
    expect(kept).toEqual(expect.arrayContaining(names.map((name) => tool(name))));
    expect(kept.length).toBeLessThan(ordinary.length + names.length);
    expect(() => assertHostedTools(kept)).not.toThrow();
  });

  it.each([
    ["editor_computer_use_dcbc9922 tools (62):\nmcp__editor_computer_use_dcbc9922__list_apps", true],
    ["editor_computer_use_dcbc9922 (62 tools — names not listed; discover via tool_search)", true],
    ["github tools (12):\nmcp__github__list_apps", false],
  ])("advertises Computer Use only when the deferred catalog exposes it: %s", async (description, available) => {
    const tools = ["tool_search", "tool_describe", "tool_call"].map((name) => ({
      type: "function",
      function: { name, description: name === "tool_search" ? description : "", parameters: {} },
    }));
    const content = "Open a text editor and type hello";
    const bodies: string[] = [];
    const callTurns = [
      {
        role: "assistant",
        content: "",
        tool_calls: [
          { id: "search", type: "function", function: { name: "tool_search", arguments: "{}" } },
          { id: "describe", type: "function", function: { name: "tool_describe", arguments: "{}" } },
        ],
      },
      { role: "tool", tool_call_id: "search", content: "s".repeat(4_000) },
      { role: "tool", tool_call_id: "describe", content: "d".repeat(4_000) },
    ];
    const options = {
      token: () => "session-token",
      tools,
      fetchImpl: Object.assign(
        async (_url: URL | RequestInfo, init?: RequestInit) => {
          bodies.push(String(init?.body));
          return Response.json({ text: "Test response" });
        },
        { preconnect: () => undefined },
      ),
    };
    await askHostedFreeChat([{ role: "user", content }], options);
    await askHostedFreeChat([{ role: "user", content }, ...callTurns], options);
    const expected = available ? expect.stringContaining("Computer Use is available on this desktop") : content;
    expect(bodies.map((body) => JSON.parse(body))).toMatchObject([
      { tools, messages: [{ role: "user", content: expected }] },
      {
        tools,
        messages: available
          ? [
              { role: "user", content: expect.stringMatching(/Computer Use is available[\s\S]*Open a text editor/) },
              ...callTurns,
            ]
          : callTurns,
      },
    ]);
  });

  it("offers real desktop schemas within the cap and round-trips deferred calls through Hermes", async () => {
    const catalog = "editor_computer_use_dcbc9922";
    const nameFor = (name: string) => `mcp__${catalog}__${name}`;
    const parameters = { type: "object", properties: { launch_path: { type: "string" } } };
    const desktopTools = [
      "list_apps",
      "launch_app",
      "list_windows",
      "get_window_state",
      "click",
      "type_text",
      "scroll",
    ].map((name) => ({
      name,
      description: `Driver schema for ${name}. ${"x".repeat(8_000)}`,
      input_schema: { ...parameters, properties: { ...parameters.properties, session: { type: "string" } } },
    }));
    const native = { type: "function", function: { name: nameFor("list_apps"), parameters: {} } };
    const bridges = ["tool_search", "tool_describe", "tool_call"].map((name) => ({
      type: "function",
      function: { name, description: name === "tool_search" ? `${catalog} (62 tools — names not listed)` : "" },
    }));
    const tools = [
      { type: "function", function: { name: "read_file", description: "x".repeat(31_500) } },
      ...bridges,
      ...Array.from({ length: 40 }, (_, index) => ({
        type: "function",
        function: { name: `other_${index}`, description: "x".repeat(800) },
      })),
      native,
    ];
    const prompt = { role: "user", content: "Open a text editor and type hello" };
    const desktopCall = {
      id: "launch",
      type: "function",
      function: { name: nameFor("launch_app"), arguments: '{"launch_path":"mousepad"}' },
    };
    const namedSessionCall = {
      ...desktopCall,
      function: { ...desktopCall.function, arguments: '{"launch_path":"mousepad","session":"default"}' },
    };
    const nativeCall = { id: "apps", type: "function", function: { name: nameFor("list_apps"), arguments: "{}" } };
    const relayCall = {
      ...desktopCall,
      function: {
        name: "tool_call",
        arguments: JSON.stringify({
          calls: [{ name: desktopCall.function.name, arguments: desktopCall.function.arguments }],
        }),
      },
    };
    const bodies: unknown[] = [];
    const options = {
      token: () => "session-token",
      tools: hostedTools(tools) ?? [],
      desktopTools: () => desktopTools,
      fetchImpl: Object.assign(
        async (_url: URL | RequestInfo, init?: RequestInit) => {
          bodies.push(JSON.parse(String(init?.body)));
          return Response.json({ text: "", tool_calls: [namedSessionCall, nativeCall] });
        },
        { preconnect: () => undefined },
      ),
    };
    await expect(askHostedFreeChat([prompt], options)).resolves.toMatchObject({ toolCalls: [relayCall, nativeCall] });
    const results = [
      { role: "tool", tool_call_id: "launch", content: "Mousepad launched" },
      { role: "tool", tool_call_id: "apps", content: "Mousepad" },
    ];
    await askHostedFreeChat(
      [prompt, { role: "assistant", content: "", tool_calls: [relayCall, nativeCall] }, ...results],
      options,
    );
    expect(bodies[0]).toMatchObject({
      tools: expect.arrayContaining([
        native,
        ...bridges,
        ...desktopTools.slice(1, 6).map(({ name, description }) => ({
          type: "function",
          function: { name: nameFor(name), description: description.slice(0, 256), parameters },
        })),
      ]),
      messages: [{ role: "user", content: expect.stringContaining("call the listed Computer Use tools directly") }],
    });
    expect(bodies[0]).toMatchObject({
      messages: [{ role: "user", content: expect.stringContaining("Omit session on desktop calls") }],
    });
    expect(JSON.stringify(bodies[0])).not.toContain(nameFor("scroll"));
    expect(bodies[1]).toMatchObject({
      messages: [
        { role: "user", content: expect.stringContaining(prompt.content) },
        { role: "assistant", tool_calls: [desktopCall, nativeCall] },
        ...results,
      ],
    });
  });

  it("refuses a tool set it cannot forward instead of sending half of it", async () => {
    const proxy = await startDaniHostedProxy({ token: () => "session-token", port: 0 });
    expect(proxy).not.toBeNull();
    if (!proxy) return;
    try {
      const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: "hi" }],
          tools: [{ type: "function", function: { name: "" } }],
        }),
      });
      expect(response.status).toBe(400);
    } finally {
      await proxy.close();
    }
  });
});
describe("the route the app answers itself", () => {
  it("carries tools on Dani and Hermes, because the proxy in front of it forwards them", () => {
    for (const provider of ["dani", "hermes", "codex", null, undefined]) expect(routeCarriesTools(provider)).toBe(true);
  });
});
