import { type DynamicRecord, isDynamicRecord } from "@dani-dex/contracts/runtime-values";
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
const IMAGE = {
  type: "image_url",
  image_url: {
    url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTBoAAAAASUVORK5CYII=",
  },
};

function parseRequestBody(body: RequestInit["body"]): DynamicRecord {
  const value = JSON.parse(String(body));
  if (!isDynamicRecord(value)) throw new Error("Expected a request body object.");
  return value;
}

function requestMessages(call: DynamicRecord | undefined): unknown[] {
  const messages = call?.messages;
  if (!Array.isArray(messages)) throw new Error("Expected an array of request messages.");
  return messages;
}

function toolGateway(): DynamicRecord[] {
  const calls: DynamicRecord[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      calls.push(parseRequestBody(init.body));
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
  it.each(["dani-free-fast", "dani-auto"])("sends image-only messages upstream for %s", async (model) => {
    const calls = toolGateway();
    const message = { role: "user", content: [IMAGE] };
    const response = await ask({ model, messages: [message] });
    expect(response.status).toBe(200);
    expect(calls[0]?.messages).toContainEqual(message);
  });

  it("sends tool screenshots after the matching tool results", async () => {
    const calls = toolGateway();
    const toolCalls = [CALL, { ...CALL, id: "call-2" }];
    const response = await ask({
      messages: [
        { role: "user", content: "Show the screenshot." },
        { role: "assistant", content: null, tool_calls: toolCalls },
        { role: "tool", tool_call_id: "call-1", content: [{ type: "text", text: "Captured." }, IMAGE] },
        { role: "tool", tool_call_id: "call-2", content: "Ready." },
      ],
      tools: TOOLS,
    });
    expect(response.status).toBe(200);
    expect(calls[0]?.messages).toEqual([
      expect.objectContaining({ role: "system" }),
      { role: "user", content: "Show the screenshot." },
      { role: "assistant", content: "", tool_calls: toolCalls },
      { role: "tool", tool_call_id: "call-1", content: "Captured." },
      { role: "tool", tool_call_id: "call-2", content: "Ready." },
      { role: "user", content: [IMAGE] },
    ]);
  });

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
    expect(requestMessages(calls[0])[0]).toEqual({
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
    expect(requestMessages(calls[0]).at(-1)).toEqual({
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

  it("takes the 100 tools the proxy forwards, and refuses one more", async () => {
    const many = Array.from({ length: 101 }, (_, index) => ({
      type: "function",
      function: { name: `tool_${index}`, parameters: { type: "object", properties: {} } },
    }));
    const calls = toolGateway();
    const messages = [{ role: "user", content: "hi" }];
    expect((await ask({ messages, tools: many.slice(0, 100) })).status).toBe(200);
    expect((await ask({ messages, tools: many })).status).toBe(400);
    expect(calls).toHaveLength(1);
  });

  it("leaves a reasoning model room to answer after it thinks", async () => {
    const calls = toolGateway();
    await ask({ messages: [{ role: "user", content: "Explain TCP congestion control." }], tools: TOOLS });
    expect(calls[0]?.max_tokens).toBe(8192);
  });

  it("answers plain chat with the house prompt, as before", async () => {
    const calls: DynamicRecord[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push(parseRequestBody(init.body));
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
