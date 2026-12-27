import { describe, expect, it } from "vitest";
import {
  ACP_SESSION_PROCESS_START_TIMEOUT_MS,
  DANI_DEX_ACP_CLIENT_CAPABILITIES,
  DANI_DEX_ACP_CLIENT_INFO,
  isDynamicToolNamespace,
  toolContentText,
  withStartModels,
} from "./acp-client";

describe("ACP client contract", () => {
  it("never claims file or terminal access it does not serve", () => {
    expect(DANI_DEX_ACP_CLIENT_CAPABILITIES.fs).toEqual({ readTextFile: false, writeTextFile: false });
    expect(DANI_DEX_ACP_CLIENT_CAPABILITIES.terminal).toBe(false);
  });

  it("names itself with the product title", () => {
    expect(DANI_DEX_ACP_CLIENT_INFO.title).toBe("dani-dex");
    expect(DANI_DEX_ACP_CLIENT_INFO.version).toMatch(/^\d+\.\d+\.\d+$/u);
  });

  it("gives a session process time to start", () => {
    expect(ACP_SESSION_PROCESS_START_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
  });

  it("adds the start-models flag without dropping the caller's params", () => {
    const params = withStartModels({ cwd: "/work", mcpServers: [] });
    expect(params).toMatchObject({ cwd: "/work", mcpServers: [] });
    expect(Object.keys(params)).toHaveLength(3);
    expect(Object.keys(withStartModels(undefined))).toHaveLength(1);
  });

  it("accepts only a well formed dynamic tool namespace", () => {
    const tool = { type: "function", name: "open", inputSchema: { type: "object" } };
    expect(isDynamicToolNamespace({ type: "namespace", name: "browser", tools: [tool] })).toBe(true);
    expect(isDynamicToolNamespace({ type: "namespace", name: "browser", tools: [{ ...tool, name: 1 }] })).toBe(false);
    expect(
      isDynamicToolNamespace({ type: "namespace", name: "browser", tools: [{ ...tool, inputSchema: null }] }),
    ).toBe(false);
    expect(isDynamicToolNamespace({ type: "tool", name: "browser", tools: [] })).toBe(false);
    expect(isDynamicToolNamespace(null)).toBe(false);
  });

  it("reads a tool's output from its text blocks", () => {
    const output = "terminal result\n- **output:** 6.8.0-generic\n- **exit_code:** 0";
    expect(toolContentText([{ type: "content", content: { type: "text", text: output } }])).toBe(output);
    expect(toolContentText([{ type: "diff", path: "/work/a.txt", oldText: "a", newText: "b" }])).toBeUndefined();
    expect(toolContentText([{ type: "content", content: { type: "text", text: " " } }])).toBeUndefined();
    expect(toolContentText(null)).toBeUndefined();
  });
});
