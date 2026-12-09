import { describe, expect, it } from "vitest";
import { isAcpInternalError } from "./boot-recovery";

describe("isAcpInternalError", () => {
  it("matches the agent's JSON-RPC internal error, also when wrapped", () => {
    const rpc = Object.assign(new Error("Internal error"), { code: -32603 });
    expect(isAcpInternalError(rpc)).toBe(true);
    expect(isAcpInternalError(Object.assign(new Error("Internal error: Background task failed"), { code: -32603 }))).toBe(true);
  });

  it("keeps real failures loud", () => {
    expect(isAcpInternalError(Object.assign(new Error("Internal error"), { code: -32602 }))).toBe(false);
    expect(isAcpInternalError(Object.assign(new Error("Session not found"), { code: -32603 }))).toBe(false);
    expect(isAcpInternalError(new Error("Internal error"))).toBe(false);
    expect(isAcpInternalError(null)).toBe(false);
  });
});
