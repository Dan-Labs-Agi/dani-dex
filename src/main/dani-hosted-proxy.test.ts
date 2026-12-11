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
  it("answers with the hosted endpoint's text, sends the session token and the pinned model", async () => {
    let seen: { url: string; authorization: string; body: unknown } | null = null;
    const result = await askHostedFreeChat([{ role: "user", content: "Say OK." }], {
      token: () => "session-token",
      model: "dani-free",
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen = {
          url,
          authorization: String((init.headers as Record<string, string>).authorization),
          body: JSON.parse(String(init.body)),
        };
        return new Response(JSON.stringify({ text: "OK" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(result).toEqual({ text: "OK" });
    expect(seen?.url).toBe("https://auth.dani.danlab.dev/v1/free-chat");
    expect(seen?.authorization).toBe("Bearer session-token");
    expect(seen?.body).toEqual({ messages: [{ role: "user", content: "Say OK." }], model: "dani-free" });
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
        "dani-free",
        "dani-free-fast",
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
    const sent: Record<string, unknown>[] = [];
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
        fetchImpl: (async (_url: string, init: { body?: string }) => {
          sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
          return new Response(
            JSON.stringify({ text: "", model: "dani-free", finish_reason: "tool_calls", tool_calls: [CALL] }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
      },
    );
    expect(sent[0]?.tools).toEqual(TOOLS);
    expect(sent[0]?.tool_choice).toBe("auto");
    expect((sent[0]?.messages as { role: string }[])[0]).toEqual({ role: "system", content: "You are Dani, a desktop agent." });
    expect(result).toEqual({ text: "", toolCalls: [CALL] });
  });

  it("drops the route's system prompt when the route carries no tools", async () => {
    const sent: Record<string, unknown>[] = [];
    await askHostedFreeChat([{ role: "system", content: "You are Dani." }, { role: "user", content: "Hello." }], {
      token: () => "session-token",
      fetchImpl: (async (_url: string, init: { body?: string }) => {
        sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return new Response(JSON.stringify({ text: "Hi." }), { status: 200 });
      }) as unknown as typeof fetch,
    });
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
