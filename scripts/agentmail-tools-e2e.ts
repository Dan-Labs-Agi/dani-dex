import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import {
  AGENTMAIL_LIST_MESSAGES_TOOL,
  AGENTMAIL_SIGNUP_TOOL,
  type AgentMailKeyStore,
  runAgentMailTool,
} from "../src/backend/agent/agentmail-tools";
import { visibleDynamicTools } from "../src/backend/agent/tools/tool-catalog";
import { ProviderCredentialStore } from "../src/main/providers/provider-credential-store";

const live = process.argv.includes("--live");
const output = join(import.meta.dirname, "../.openbot-build");
await mkdir(output, { recursive: true });
const root = await mkdtemp(join(output, "agentmail-"));
const path = join(root, "credentials.json");
const encryptionKey = randomBytes(32);
const cipher = {
  encrypt: (value: string) => {
    const iv = randomBytes(12);
    const encryption = createCipheriv("aes-256-gcm", encryptionKey, iv);
    return Buffer.concat([iv, encryption.update(value), encryption.final(), encryption.getAuthTag()]);
  },
  decrypt: (value: Buffer) => {
    const decryption = createDecipheriv("aes-256-gcm", encryptionKey, value.subarray(0, 12));
    decryption.setAuthTag(value.subarray(-16));
    return Buffer.concat([decryption.update(value.subarray(12, -16)), decryption.final()]).toString("utf8");
  },
};
let credentials = new ProviderCredentialStore(path, cipher);
await Effect.runPromise(credentials.load());
let agentId = "agent-1";
let keyName: Parameters<typeof credentials.secret>[0] | undefined;
const keys: AgentMailKeyStore = {
  available: () => true,
  secret: (name) => credentials.secret(name),
  setSecrets: (changes) => {
    keyName = changes[0]?.[0];
    return credentials.setSecrets(changes);
  },
};
let calls = 0;
async function call(tool: Parameters<typeof runAgentMailTool>[0], args: unknown) {
  calls += 1;
  const result = await Effect.runPromise(runAgentMailTool(tool, args, agentId, keys));
  const content = result.contentItems[0];
  assert.ok(content?.type === "inputText");
  return { success: result.success, text: content.text };
}

const originalFetch = globalThis.fetch;
const statuses: number[] = [];
const fakeKey = randomBytes(32).toString("hex");
const mockInbox = "test@agentmail.to";
let listMode: "empty" | "message" | "error" = "empty";
let agentVerified = false;
globalThis.fetch = Object.assign(
  async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    assert.ok(typeof url === "string");
    let response: Response;
    if (live) response = await originalFetch(url, init);
    else if (url === "https://api.agentmail.to/v0/agent/sign-up") {
      assert.equal(init?.method, "POST");
      assert.match(JSON.parse(String(init?.body)).username, /^dani-[a-f0-9]+$/u);
      response = Response.json({ api_key: fakeKey, inbox_id: mockInbox, organization_id: "org" });
    } else if (url === "https://api.agentmail.to/v0/organizations") {
      assert.ok(new Headers(init?.headers).get("Authorization") === `Bearer ${fakeKey}`);
      response = Response.json({ agent_verified: agentVerified });
    } else {
      assert.equal(url, "https://api.agentmail.to/v0/inboxes/test%40agentmail.to/messages?limit=20");
      assert.ok(new Headers(init?.headers).get("Authorization") === `Bearer ${fakeKey}`);
      if (listMode === "error") response = Response.json({ error: fakeKey }, { status: 403 });
      else {
        const messages =
          listMode === "empty"
            ? []
            : [
                {
                  message_id: "m1",
                  from: "sender@example.com",
                  subject: "Welcome",
                  preview: fakeKey,
                  timestamp: "2026-01-01T00:00:00Z",
                  headers: { unrelated: fakeKey },
                },
              ];
        response = Response.json({ count: messages.length, messages });
      }
    }
    statuses.push(response.status);
    return response;
  },
  { preconnect: originalFetch.preconnect },
);

try {
  const tools = visibleDynamicTools("codex").find((group) => group.name === "openbot")?.tools;
  assert.ok(tools?.some(({ name }) => name === AGENTMAIL_SIGNUP_TOOL));
  assert.ok(tools?.some(({ name }) => name === AGENTMAIL_LIST_MESSAGES_TOOL));
  if (!live) {
    assert.equal((await call(AGENTMAIL_SIGNUP_TOOL, { username: 123 })).success, false);
    assert.equal((await call(AGENTMAIL_SIGNUP_TOOL, { humanEmail: "invalid" })).success, false);
    assert.deepEqual(statuses, []);
  }
  const signup = await call(AGENTMAIL_SIGNUP_TOOL, {});
  if (!signup.success) throw new Error(signup.text);
  assert.ok(keyName);
  const key = credentials.secret(keyName);
  assert.ok(key);
  assert.ok(!signup.text.includes(key));
  assert.ok(!(await readFile(path, "utf8")).includes(key));
  const restarted = new ProviderCredentialStore(path, cipher);
  await Effect.runPromise(restarted.load());
  assert.ok(restarted.secret(keyName) === key);
  credentials = restarted;
  const { inboxId, emailAddress } = JSON.parse(signup.text);
  assert.ok(typeof inboxId === "string");
  assert.equal(emailAddress, inboxId);
  if (!live) {
    agentId = "other-agent";
    assert.equal((await call(AGENTMAIL_LIST_MESSAGES_TOOL, { inboxId })).success, false);
    agentId = "agent-1";
  }
  const list = await call(AGENTMAIL_LIST_MESSAGES_TOOL, { inboxId });
  if (!list.success) throw new Error(list.text);
  assert.ok(!list.text.includes(key));
  const { count, messages } = JSON.parse(list.text);
  assert.equal(count, messages.length);
  if (!live) {
    assert.equal(count, 0);
    assert.equal(JSON.parse(list.text).claim.mailHeld, true);
    assert.match(JSON.parse(list.text).notice, /unclaimed/u);
    agentVerified = true;
    listMode = "message";
    const received = await call(AGENTMAIL_LIST_MESSAGES_TOOL, { inboxId });
    assert.equal(received.success, true);
    assert.deepEqual(JSON.parse(received.text), {
      count: 1,
      messages: [
        {
          id: "m1",
          from: "sender@example.com",
          subject: "Welcome",
          preview: "[redacted]",
          timestamp: "2026-01-01T00:00:00Z",
        },
      ],
      claim: { verified: true, mailHeld: false },
    });
    listMode = "error";
    const failed = await call(AGENTMAIL_LIST_MESSAGES_TOOL, { inboxId });
    assert.equal(failed.success, false);
    assert.equal(JSON.parse(failed.text).httpStatus, 403);
    assert.ok(!failed.text.includes(key));
  }
  const result = {
    inboxId,
    emailAddress,
    encryptedKeyStoredAndReloaded: true,
    keyInToolOutput: false,
    httpStatuses: statuses,
    messageCount: count,
    messages,
    toolCallCount: calls,
  };
  await writeFile(join(output, `agentmail-tools-${live ? "live" : "mock"}.json`), JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify(result)}\n`);
} finally {
  globalThis.fetch = originalFetch;
  await rm(root, { recursive: true, force: true });
}
