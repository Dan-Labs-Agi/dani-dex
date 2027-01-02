import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";
import { fetch } from "expo/fetch";
import { boundedText } from "./bounded-text";
import type { ChatCredentials } from "./credentials";

/**
 * A single fresh, typed session. Neither the peer nor a tool can supply a URL, headers, model,
 * credentials or a session to resume.
 */
const URL = "https://chatgpt.com/realtime/sd";
const HANDSHAKE_MS = 15_000;
const MAX_ANSWER = 131_072;
const MAX_REFUSAL = 8192;
// TODO: Switch to "android" before release, once Android offers are supported.
const PROTOTYPE_PLATFORM = "macos";

const ENTITLEMENT = [
  "entitlement",
  "access denied",
  "no access",
  "not have access",
  "n’t have access",
  "n't have access",
  "skydive access required",
  "forbidden",
  "not entitled",
  "permission denied",
  "skydive not enabled",
  "skydive is not enabled",
];
const ACCESS = [
  "permission",
  "access",
  "unauthorized",
  "not allowed",
  "unsupported client",
  "entitlement",
  "forbidden",
  "not enabled",
  "authorization",
];
const FIELDS = [
  "keyboard",
  "command_extensions",
  "timing",
  "reasoning_effort",
  "drawing",
  "previews",
  "model",
  "audio",
  "video",
  "transport",
  "computer",
  "input",
  "session",
];

/** Emits only local constants. A refusal can echo any part of the request, so it never goes further. */
export function refusalCategory(status: number, body: string | null): string {
  if (status === 401 || status === 403) return "access";
  if (status !== 400) return "";
  const message = (body ?? "").toLowerCase();
  if (!message.trim()) return "empty";
  const has = (words: string[], text = message) => words.some((word) => text.includes(word));
  if (has(["<html"])) return "html";
  if (has(["platform", "macos", "android"])) return "platform";
  if (has(ENTITLEMENT, message.replaceAll("_", " ").replaceAll("-", " "))) return "entitlement";
  if (has(ACCESS)) return "access";
  if (has(["sdp", "webrtc"])) return "transport";
  const field = FIELDS.find((name) => message.includes(name));
  if (field) return field;
  if (has(["missing", "required", "validation"])) return "schema";
  return message.trimStart().startsWith("{") ? "json" : "other";
}

export class SignalingStatus extends Error {
  constructor(
    readonly status: number,
    readonly category: string,
  ) {
    super(`Skydive HTTP ${status} ${category}`);
  }

  get accessDenied(): boolean {
    return this.status === 403 || (this.status === 400 && this.category === "entitlement");
  }
}

/** The foreground overlay renders annotations in both input modes. */
export function chatOffer(sdp: string) {
  return {
    session: {
      type: "skydive",
      computer: {
        platform: PROTOTYPE_PLATFORM,
        reasoning_effort: "low",
        command_extensions: ["hangup"],
        timing: { sleep_mode: "relative", client_monotonic: true, client_action_freshness: true },
        keyboard: { keys: [], symbolic_hotkeys: [] },
        drawing: { supported: ["ink", "annotations.clear"] },
        previews: [],
      },
      input: [],
    },
    transport: { type: "webrtc", dcid: 0, sdp },
  };
}

export function parseAnswer(body: unknown): { id: string; sdp: string } {
  const session = isDynamicRecord(body) ? body.session : null;
  const transport = isDynamicRecord(body) ? body.transport : null;
  if (isDynamicRecord(session) && isDynamicRecord(transport)) {
    const { id } = session;
    const { type, dcid, sdp } = transport;
    if (
      type === "webrtc" &&
      (dcid === undefined || dcid === 0) &&
      isString(id) &&
      id.trim() &&
      id.length <= 256 &&
      isString(sdp) &&
      sdp.startsWith("v=0")
    )
      return { id, sdp };
  }
  throw new Error("Invalid Skydive answer");
}

async function post(sdp: string, credentials: () => Promise<ChatCredentials>, signal: AbortSignal) {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  const deadline = performance.now() + HANDSHAKE_MS;
  const timer = setTimeout(cancel, HANDSHAKE_MS);
  signal.addEventListener("abort", cancel);
  try {
    const { token, accountId } = await credentials();
    if (signal.aborted || performance.now() >= deadline) throw new Error("Skydive ended");
    if (!token.trim()) throw new Error("Sign-in required");
    const response = await fetch(URL, {
      method: "POST",
      headers: {
        "User-Agent": process.env.EXPO_OS === "ios" ? "Dash-iOS/1" : "Dash-Android/1",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(accountId !== null && { "ChatGPT-Account-Id": accountId }),
      },
      body: JSON.stringify(chatOffer(sdp)),
      redirect: "manual",
      credentials: "omit",
      signal: abort.signal,
    });
    if (response.status < 200 || response.status >= 300) {
      const detail = response.status === 400 ? await boundedText(response, MAX_REFUSAL).catch(() => null) : null;
      throw new SignalingStatus(response.status, refusalCategory(response.status, detail));
    }
    return parseAnswer(JSON.parse(await boundedText(response, MAX_ANSWER)));
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

/** Trades a WebRTC offer for OpenAI's answer. A 401 is tried once more with a refreshed token. */
export async function signalChat(
  sdp: string,
  credentials: (refresh: boolean) => Promise<ChatCredentials>,
  signal: AbortSignal,
) {
  try {
    return await post(sdp, () => credentials(false), signal);
  } catch (error) {
    if (!(error instanceof SignalingStatus) || error.status !== 401 || signal.aborted) throw error;
    return post(sdp, () => credentials(true), signal);
  }
}
