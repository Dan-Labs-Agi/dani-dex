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

afterEach(() => vi.unstubAllGlobals());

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
const CALL = { id: "call-1", type: "function", function: { name: "get_app_version", arguments: "{}" } };

function toolGateway(): Record<string, unknown>[] {
  const calls: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: null, tool_calls: [CALL] },
              finish_reason: "tool_calls",
            },
          ],
        }),
        { status: 200 },
      );
    }),
  );
  return calls;
}

describe("freeChat with tools", () => {
  it("sends the schema upstream and answers with the call", async () => {
    const calls = toolGateway();
    const body = await (
      await ask({
        messages: [
          { role: "system", content: "You are Dani, a desktop agent." },
          { role: "user", content: "Which version is installed?" },
        ],
        tools: TOOLS,
      })
    ).json();
    expect(calls[0]?.tools).toEqual(TOOLS);
    expect((calls[0]?.messages as { role: string }[])[0]).toEqual({
      role: "system",
      content: "You are Dani, a desktop agent.",
    });
    expect(body).toEqual({ text: "", finish_reason: "tool_calls", tool_calls: [CALL] });
  });

  it("takes a tool result as the turn to answer", async () => {
    const calls = toolGateway();
    const response = await ask({
      messages: [
        { role: "user", content: "Which version is installed?" },
        { role: "assistant", content: null, tool_calls: [CALL] },
        { role: "tool", tool_call_id: "call-1", content: '{"version":"0.81.9"}' },
      ],
      tools: TOOLS,
    });
    expect(response.status).toBe(200);
    expect((calls[0]?.messages as { role: string }[]).at(-1)).toEqual({
      role: "tool",
      content: '{"version":"0.81.9"}',
      tool_call_id: "call-1",
    });
  });

  it("refuses a tool set it cannot forward", async () => {
    const calls = toolGateway();
    const response = await ask({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "function" }] });
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("answers plain chat with the house prompt, as before", async () => {
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Hello." } }] }), {
          status: 200,
        });
      }),
    );
    const body = await (await ask({ messages: [{ role: "user", content: "hi" }] })).json();
    expect(body).toEqual({ text: "Hello." });
    expect(calls[0]?.tools).toBeUndefined();
    expect(calls[0]?.messages).toEqual([
      { role: "system", content: "You are Dani, a helpful assistant. Keep answers clear and short." },
      { role: "user", content: "hi" },
    ]);
    await ask({
      messages: [
        { role: "system", content: "Start with the draft." },
        { role: "user", content: "Draft an email." },
      ],
    });
    expect(calls[1]?.tools).toBeUndefined();
    expect(calls[1]?.messages).toEqual([
      { role: "system", content: "Start with the draft." },
      { role: "user", content: "Draft an email." },
    ]);
  });
});
