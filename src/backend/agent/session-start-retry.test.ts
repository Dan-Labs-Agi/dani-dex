import { describe, expect, it } from "vitest";
import { SessionStartRetry } from "./session-start-retry";

describe("session start retries", () => {
  it("allows three resume retries per lane before refusing and resetting that lane", () => {
    const retry = new SessionStartRetry({ scheduleDrain: () => undefined });
    expect(retry.mayRetryResume("agent", "chat")).toBe(true);
    expect(retry.mayRetryResume("agent", "chat")).toBe(true);
    expect(retry.mayRetryResume("agent", "chat")).toBe(true);
    expect(retry.mayRetryResume("agent", "task")).toBe(true);
    expect(retry.mayRetryResume("agent", "chat")).toBe(false);
    expect(retry.mayRetryResume("agent", "chat")).toBe(true);
  });

  it("clears the retry budget for a forgotten agent", () => {
    const retry = new SessionStartRetry({ scheduleDrain: () => undefined });
    for (let n = 0; n < 3; n += 1) retry.mayRetryResume("agent", "chat");
    retry.forget("agent");
    expect(retry.mayRetryResume("agent", "chat")).toBe(true);
  });
});
