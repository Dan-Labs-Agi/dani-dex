import { describe, expect, it, vi } from "vitest";
import { callbackCode, callbackResponse } from "./callback";
import { exchangedCredentials, storedCredentials } from "./credentials";
import { chatOffer, parseAnswer, refusalCategory, SignalingStatus, signalChat } from "./signaling";

const fetch = vi.hoisted(() => vi.fn());
vi.mock("expo/fetch", () => ({ fetch }));

const ANSWER = { session: { id: "s1" }, transport: { type: "webrtc", dcid: 0, sdp: "v=0\r\n" } };
const credentials = async (refresh: boolean) => ({ token: refresh ? "new" : "old", accountId: "acc" });
const jwt = (account: string) =>
  `h.${btoa(JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: account } }))}.s`;

describe("signalling", () => {
  it("offers a typed session with ink and reads only a WebRTC answer", () => {
    expect(chatOffer("v=0").session.computer.drawing.supported).toEqual(["ink", "annotations.clear"]);
    expect(parseAnswer(ANSWER)).toEqual({ id: "s1", sdp: "v=0\r\n" });
    expect(() => parseAnswer({ ...ANSWER, transport: { ...ANSWER.transport, dcid: 1 } })).toThrow();
  });

  it("names a refusal with local words only", () => {
    expect(refusalCategory(400, "skydive_not_enabled")).toBe("entitlement");
    expect(refusalCategory(400, "bad sdp")).toBe("transport");
    expect(refusalCategory(400, "")).toBe("empty");
    expect(refusalCategory(500, "secret")).toBe("");
    expect(new SignalingStatus(400, "entitlement").accessDenied).toBe(true);
  });

  it("refreshes the token once after a 401, without following redirects or sending cookies", async () => {
    fetch.mockResolvedValueOnce(new Response("", { status: 401 }));
    fetch.mockResolvedValueOnce(new Response(JSON.stringify(ANSWER)));
    expect(await signalChat("v=0", credentials, new AbortController().signal)).toEqual({ id: "s1", sdp: "v=0\r\n" });
    const [, request] = fetch.mock.calls[1] ?? [];
    expect(request).toMatchObject({ redirect: "manual", credentials: "omit" });
    expect(request.headers).toMatchObject({ Authorization: "Bearer new", "ChatGPT-Account-Id": "acc" });
  });
});

describe("sign-in", () => {
  it("keeps the workspace on a refresh but not across a fresh login", () => {
    expect(exchangedCredentials({ access_token: "t", id_token: jwt("w1") }).accountId).toBe("w1");
    const old = storedCredentials({ access_token: jwt("w1") });
    expect(exchangedCredentials({ access_token: "t" }, old).accountId).toBe("w1");
    expect(exchangedCredentials({ access_token: "t" }).accountId).toBeNull();
  });

  it("accepts only the redirect that carries this sign-in's state", () => {
    const line = (query: string) => `GET /auth/callback?${query} HTTP/1.1`;
    expect(callbackCode(line("code=a%2Fb&state=s"), "s")).toEqual({ code: "a/b" });
    expect(callbackCode(line("error=denied&state=s"), "s")).toEqual({ code: null });
    expect(callbackCode(line("code=a&state=other"), "s")).toBeNull();
    expect(callbackCode("GET /favicon.ico HTTP/1.1", "s")).toBeNull();
    expect(callbackResponse("ok", "app://done")).toContain("Location: app://done\r\n");
  });
});
