import { afterEach, describe, expect, it, vi } from "vitest";
import { connectGemini, geminiEnded, geminiFailure } from "./gemini-live";

afterEach(() => vi.unstubAllGlobals());

describe("Gemini Live", () => {
  it("trades the offer for an answer in two calls", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "abc" })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ answer_sdp: "v=0 answer" })));
    vi.stubGlobal("fetch", fetch);

    await expect(connectGemini("k", "v=0 offer")).resolves.toBe("v=0 answer");
    expect(fetch.mock.calls[1]?.[0]).toMatch(/\/interactions\/abc:webrtc$/);
    expect(JSON.parse(fetch.mock.calls[1]?.[1].body)).toEqual({ offer_sdp: "v=0 offer" });
  });

  it("reports a rejected key", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 403 })));
    await expect(connectGemini("k", "v=0")).rejects.toMatchObject({ failure: "key" });
  });

  it("names the other HTTP failures", () => {
    expect(geminiFailure(400, "API_KEY_INVALID")).toBe("key");
    expect(geminiFailure(429, "")).toBe("limit");
    expect(geminiFailure(404, "")).toBe("model");
    expect(geminiFailure(500, "")).toBe("failed");
  });

  it("finds the end of a session in single and batched events", () => {
    expect(geminiEnded('{"event_type":"interaction.completed"}')).toBe("completed");
    expect(geminiEnded('{"events":[{"event_type":"interaction.status_update","status":"failed"}]}')).toBe("failed");
    expect(geminiEnded('[{"event_type":"output.interrupted"}]')).toBeNull();
    expect(geminiEnded('{"event_type":"error"}')).toBeNull();
    expect(geminiEnded("not json")).toBe("failed");
  });
});
