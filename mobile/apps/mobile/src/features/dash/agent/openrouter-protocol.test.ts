import { describe, expect, it } from "vitest";
import { callResult, closeFailure, configure, handshakeFailure, parseRouterEvent } from "./openrouter-protocol";

describe("OpenRouter protocol", () => {
  it("gives tools only to a session that controls the phone", () => {
    expect(JSON.parse(configure(true, "voice")).session.tools).toHaveLength(13);
    const voice = JSON.parse(configure(false, "voice")).session;
    expect(voice.instructions).toBe("voice");
    expect(voice.tools).toBeUndefined();
  });

  it("reads calls, interruptions and errors without keeping server text", () => {
    const call = { type: "response.function_call_arguments.done", call_id: "1", name: "go_home", arguments: "" };
    expect(parseRouterEvent(JSON.stringify(call))).toEqual({ type: "call", id: "1", name: "go_home", args: {} });
    const error = { type: "error", error: { code: "bad thing: sk-123" } };
    expect(parseRouterEvent(JSON.stringify(error))).toEqual({ type: "problem", code: "unknown" });
    expect(() => parseRouterEvent("[]")).toThrow();
  });

  it("answers a call with its outcome", () => {
    const item = JSON.parse(callResult({ type: "call", id: "1", name: "tap", args: {} }, "No")).item;
    expect(JSON.parse(item.output)).toEqual({ error: "No" });
  });

  it("names why a session could not start or ended", () => {
    expect(handshakeFailure("Expected HTTP 101 response but was '402 Payment Required'")).toBe("credit");
    expect(handshakeFailure("Unable to resolve host")).toBe("failed");
    expect(closeFailure(1000, "")).toBeNull();
    expect(closeFailure(1011, "budget_exhausted")).toBe("credit");
  });
});
