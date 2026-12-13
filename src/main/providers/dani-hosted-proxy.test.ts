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

  it("drops the route's system prompt when the route carries no tools", async () => {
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
    expect(sent[0]?.messages).toEqual([{ role: "user", content: "Hello." }]);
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
