// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  askHostedFreeChat,
  assertHostedTools,
  hostedFreeChatTurns,
  hostedTools,
  startDaniHostedProxy,
} from "./dani-hosted-proxy";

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
      fetchImpl: (async () =>
        new Response(JSON.stringify({ text: "Tokyo." }), { status: 200 })) as unknown as typeof fetch,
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
    // The route refuses a system message next to tools, so the instructions ride in the user turn.
    const firstTurn = (sent[0]?.messages as { role: string; content: string }[])[0];
    expect(firstTurn?.role).toBe("user");
    expect(firstTurn?.content).toContain("You are Dani, a desktop agent.");
    expect(firstTurn?.content).toContain("Which version is installed?");
    expect((sent[0]?.messages as { role: string }[]).some((m) => m.role === "system")).toBe(false);
    expect(result).toEqual({ text: "", toolCalls: [CALL] });
  });

  it("drops the route's system prompt when the route carries no tools", async () => {
    const sent: Record<string, unknown>[] = [];
    await askHostedFreeChat(
      [
        { role: "system", content: "You are Dani." },
        { role: "user", content: "Hello." },
      ],
      {
        token: () => "session-token",
        fetchImpl: (async (_url: string, init: { body?: string }) => {
          sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
          return new Response(JSON.stringify({ text: "Hi." }), { status: 200 });
        }) as unknown as typeof fetch,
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
