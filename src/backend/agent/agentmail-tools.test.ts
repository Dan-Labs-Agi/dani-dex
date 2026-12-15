import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AGENTMAIL_LIST_MESSAGES_TOOL,
  AGENTMAIL_SIGNUP_TOOL,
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

async function call(tool: string, args: unknown, keys = keyStore()) {
  const result = await Effect.runPromise(runAgentMailTool(tool as never, args, "agent-1", keys));
  return { success: result.success, text: result.contentItems[0]?.text ?? "", parsed: JSON.parse(result.contentItems[0]?.text ?? "{}") };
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
    expect(result.parsed.claim.claimSteps).toContain("console.agentmail.to/claim");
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
