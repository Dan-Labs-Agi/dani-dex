import { CONVERSATION_TRACE_TEXT_LIMIT } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { redactMcpValues } from "../../mcp/mcp-redaction";
import type { ThreadItem } from "../../protocol";
import { daniDexTool, toolCallName, toolFailureText, toolResultText } from "../conversation/thread-items";
import { resolveDeferredTool } from "./tool-catalog";

const secret = "tok_9f8e7d6c5b4a3210";
const redact = (text: string) => redactMcpValues(text, [secret]);

function item(fields: { type: string; status?: string; [key: string]: unknown }): ThreadItem {
  return { id: "item-1", ...fields };
}

describe("toolFailureText", () => {
  it("gives no text for a step that did not fail", () => {
    expect(toolFailureText(item({ type: "mcpToolCall", status: "completed", error: secret }), redact)).toBeNull();
  });

  it("masks a secret in the error of a failed tool", () => {
    const text = toolFailureText(
      item({ type: "mcpToolCall", status: "failed", error: { message: `401 for key ${secret}` } }),
      redact,
    );
    expect(text).toBe("401 for key •••");
  });

  it("masks a secret that the cut would divide", () => {
    const filler = "x".repeat(CONVERSATION_TRACE_TEXT_LIMIT - 8);
    const text = toolFailureText(
      item({ type: "dynamicToolCall", status: "failed", result: `${filler}${secret}` }),
      redact,
    );
    expect(text).toBe(`${filler}•••`);
    expect(text?.length).toBeLessThanOrEqual(CONVERSATION_TRACE_TEXT_LIMIT);
  });

  it("keeps the end of a long command output, where the error is", () => {
    const output = `${"line\n".repeat(CONVERSATION_TRACE_TEXT_LIMIT)}npm ERR! token ${secret} is not valid`;
    const text = toolFailureText(item({ type: "toolCall", name: "Bash", status: "failed", error: output }), redact);
    expect(text?.endsWith("npm ERR! token ••• is not valid")).toBe(true);
    expect(text?.length).toBe(CONVERSATION_TRACE_TEXT_LIMIT);
  });
});

describe("toolCallName", () => {
  it.each(["dani", "openbot"])("reads the tools of a saved chat with the server name %s", (server) => {
    const remember = { tool: "remember", status: "completed" };
    for (const saved of [
      { type: "dynamicToolCall", namespace: server, ...remember },
      { type: "mcpToolCall", server, ...remember },
      { type: "toolCall", name: `mcp__${server}__remember` },
      { type: "toolCall", name: `mcp__${server}__tool_call`, arguments: { name: `${server}.remember` } },
      { type: "toolCall", name: "tool_call", arguments: { name: `mcp__${server}__remember` } },
    ]) {
      expect(toolCallName(item(saved))).toBe("dani.remember");
      expect(daniDexTool(item(saved))).toBe("remember");
    }
    const hermes = { type: "toolCall", name: `mcp__editor_${server}_1a2b3c4d__remember` };
    expect(toolCallName(item(hermes))).toBe("editor_dani_1a2b3c4d.remember");
    const open = { type: "dynamicToolCall", namespace: `${server}_browser`, tool: "open" };
    expect(toolCallName(item(open))).toBe("dani_browser.open");
  });

  it("keeps the name of a server that a person added", () => {
    const server = "openbot_deadbeef";
    const own = { type: "toolCall", name: `mcp__${server}__remember` };
    expect(toolCallName(item(own))).toBe(`${server}.remember`);
  });

  it("runs a tool that is called by its old name", () => {
    for (const name of ["dani.remember", "openbot.remember", "mcp__openbot__remember"]) {
      const params = { threadId: "t", turnId: "u", callId: "c", namespace: "dani", tool: "tool_call" };
      const call = { ...params, arguments: { name, arguments: { text: "Likes tea" } } };
      expect(resolveDeferredTool(call, "claude")).toMatchObject({ namespace: "dani", tool: "remember" });
    }
  });
});

describe("toolResultText", () => {
  it("masks a secret in the result of a finished tool", () => {
    const text = toolResultText(
      item({ type: "toolCall", name: "mcp__dani__create_routine", status: "completed", output: `saved ${secret}` }),
      redact,
    );
    expect(text).toBe("saved •••");
  });
});
