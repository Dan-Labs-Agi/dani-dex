import { describe, expect, it } from "vitest";
import { readRequest } from "./cua-driver-action-tap";

const call = (tool: string, args: Record<string, unknown>) => JSON.stringify({ method: "call", name: tool, args });

describe("readRequest", () => {
  it("carries the call's own arguments, so an action can be recorded as it was asked for", () => {
    const request = readRequest(call("click", { pid: 7, window_id: 2, element_token: "tok-9" }), 100, () => null);
    expect(request.action?.tool).toBe("click");
    expect(request.action?.pid).toBe(7);
    expect(request.action?.windowId).toBe(2);
    expect(request.action?.args).toMatchObject({ element_token: "tok-9" });
  });

  it("carries the typed text and the point of a coordinate click", () => {
    const typed = readRequest(call("type_text", { pid: 7, window_id: 2, text: "alex42" }), 1, () => null);
    expect(typed.action?.args.text).toBe("alex42");
    const clicked = readRequest(call("click", { pid: 7, window_id: 2, x: 30, y: 40 }), 1, () => null);
    expect(clicked.action?.args).toMatchObject({ x: 30, y: 40 });
  });
});
