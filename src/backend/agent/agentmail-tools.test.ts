import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AGENTMAIL_LIST_MESSAGES_TOOL,
  AGENTMAIL_SIGNUP_TOOL,
  AGENTMAIL_VERIFY_TOOL,
  type AgentMailKeyStore,
  runAgentMailTool,
} from "./agentmail-tools";

const KEY = "am_us_unit_test_key_0123456789";
const INBOX = "dani-unit@agentmail.to";
const HUMAN = "owner@example.com";

interface RecordedCall {
  url: string;
  method: string;
  body?: unknown;
}

let calls: RecordedCall[] = [];
let verified = false;
let messages: { message_id: string; from: string; subject?: string; timestamp: string }[] = [];
let saved: Map<string, string>;

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function keyStore(): AgentMailKeyStore {
  saved = new Map();
  return {
    available: () => true,
    secret: (name) => saved.get(name) ?? null,
    setSecrets: (changes) =>
      Effect.sync(() => {
        for (const [name, value] of changes) saved.set(name, value);
      }),
  };
}

type AgentMailTool = Parameters<typeof runAgentMailTool>[0];

async function call(tool: AgentMailTool, args: unknown, keys = keyStore()) {
  const result = await Effect.runPromise(runAgentMailTool(tool, args, "agent-1", keys));
  return {
    success: result.success,
    text: result.contentItems[0]?.text ?? "",
    parsed: JSON.parse(result.contentItems[0]?.text ?? "{}"),
  };
}

beforeEach(() => {
  calls = [];
  verified = false;
  messages = [];
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.endsWith("/v0/agent/sign-up")) return reply({ api_key: KEY, inbox_id: INBOX, organization_id: "org-1" });
    if (url.endsWith("/v0/agent/human")) return reply({ human_email: HUMAN, instructions: "Check your mail." });
    if (url.endsWith("/v0/agent/verify")) {
      verified = true;
      return reply({ verified: true });
    }
    if (url.endsWith("/v0/agent/verify")) {
      verified = true;
      return reply({ verified: true });
    }
    if (url.includes("/messages?")) return reply({ count: messages.length, messages });
    if (url.endsWith("/v0/organizations")) return reply({ agent_verified: verified });
    return reply({ name: "NotFoundError" }, 404);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("agentmail_signup", () => {
  it("says a new inbox is unclaimed and keeps the key out of the result", async () => {
    const keys = keyStore();
    const result = await call(AGENTMAIL_SIGNUP_TOOL, {}, keys);

    expect(result.success).toBe(true);
    expect(result.parsed.inboxId).toBe(INBOX);
    expect(result.parsed.claim).toMatchObject({ verified: false, mailHeld: true });
    expect(result.parsed.claim.claimSteps).toContain("openbot.agentmail_verify");
    expect(result.parsed.notice).toContain("unclaimed");
    expect(result.parsed.notice).toContain("holds mail from other senders");
    expect(result.text).not.toContain(KEY);
    expect([...saved.values()]).toEqual([KEY]);
  });
});

describe("agentmail_list_messages", () => {
  it("distinguishes an unclaimed inbox from an empty one", async () => {
    const keys = keyStore();
    await call(AGENTMAIL_SIGNUP_TOOL, {}, keys);

    const result = await call(AGENTMAIL_LIST_MESSAGES_TOOL, { inboxId: INBOX }, keys);

    expect(result.success).toBe(true);
    expect(result.parsed.count).toBe(0);
    expect(result.parsed.claim).toMatchObject({ verified: false, mailHeld: true });
    expect(result.parsed.notice).toContain("unclaimed");
    expect(result.text).not.toContain(KEY);
  });

  it("returns the message and no held notice once the inbox is verified", async () => {
    const keys = keyStore();
    await call(AGENTMAIL_SIGNUP_TOOL, {}, keys);
    verified = true;
    messages = [{ message_id: "m1", from: "sender@example.com", subject: "Hello", timestamp: "2026-12-15T00:00:00Z" }];

    const result = await call(AGENTMAIL_LIST_MESSAGES_TOOL, { inboxId: INBOX }, keys);

    expect(result.parsed.count).toBe(1);
    expect(result.parsed.messages[0]).toMatchObject({ from: "sender@example.com", subject: "Hello" });
    expect(result.parsed.claim).toMatchObject({ verified: true, mailHeld: false });
    expect(result.parsed.notice).toBeUndefined();
  });
});

describe("agentmail_signup with the user's email", () => {
  it("sends human_email and asks for the code", async () => {
    const keys = keyStore();
    const result = await call(AGENTMAIL_SIGNUP_TOOL, { humanEmail: HUMAN }, keys);

    expect(result.success).toBe(true);
    expect(calls.find((entry) => entry.url.endsWith("/v0/agent/sign-up"))?.body).toMatchObject({
      human_email: HUMAN,
    });
    expect(result.parsed.claim).toMatchObject({ verified: false, mailHeld: true, codeSent: true });
    expect(result.parsed.notice).toContain("6-digit code");
    expect(result.text).not.toContain(KEY);
  });
});

describe("agentmail_signup guards", () => {
  it("refuses a plus-address before calling AgentMail", async () => {
    const keys = keyStore();
    const before = calls.length;

    const result = await call(AGENTMAIL_SIGNUP_TOOL, { humanEmail: "someone+tag@example.com" }, keys);

    expect(result.success).toBe(false);
    expect(result.parsed.error).toContain("real email address");
    expect(calls.length).toBe(before);
  });

  it("explains an address that is already bound instead of surfacing the raw error", async () => {
    const keys = keyStore();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith("/v0/agent/sign-up"))
        return reply(
          { name: "AlreadyExistsError", code: "already_exists", message: "Organization already exists" },
          403,
        );
      return original(input, init);
    });

    const result = await call(AGENTMAIL_SIGNUP_TOOL, { humanEmail: HUMAN }, keys);

    expect(result.success).toBe(false);
    expect(result.parsed.error).toContain("already bound");
    expect(result.parsed.error).toContain("console.agentmail.to");
  });
});

describe("the account signup instruction", () => {
  it("walks the user through email, code and verified state in the app", async () => {
    const { ACCOUNT_SIGNUP_RULE } = await import("./instructions/developer-instructions");
    expect(ACCOUNT_SIGNUP_RULE).toContain("openbot.ask_ui");
    expect(ACCOUNT_SIGNUP_RULE).toContain("humanEmail");
    expect(ACCOUNT_SIGNUP_RULE).toContain("openbot.agentmail_verify");
    expect(ACCOUNT_SIGNUP_RULE).toContain("verified");
  });
});

describe("agentmail_verify", () => {
  it("verifies with the user's code and lifts the hold", async () => {
    const keys = keyStore();
    await call(AGENTMAIL_SIGNUP_TOOL, { humanEmail: HUMAN }, keys);

    const result = await call(AGENTMAIL_VERIFY_TOOL, { inboxId: INBOX, code: "123456" }, keys);

    expect(result.success).toBe(true);
    expect(result.parsed.claim).toMatchObject({ verified: true, mailHeld: false });
    expect(calls.find((entry) => entry.url.endsWith("/v0/agent/verify"))?.body).toEqual({ otp_code: "123456" });
    expect(result.text).not.toContain("123456");
  });

  it("refuses a code that is not six digits before calling AgentMail", async () => {
    const keys = keyStore();
    await call(AGENTMAIL_SIGNUP_TOOL, {}, keys);
    const before = calls.length;

    const result = await call(AGENTMAIL_VERIFY_TOOL, { inboxId: INBOX, code: "12ab" }, keys);

    expect(result.success).toBe(false);
    expect(calls.length).toBe(before);
  });
});
