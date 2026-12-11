import { describe, expect, it } from "vitest";
import { emailVerify, normalizeCodeInput } from "./emailcode";

const SECRET = "test-state-secret";
const EMAIL = "somdipto.danlab@gmail.com";
const CODE = "ABCD2345";

/** Only the statements the verify path runs, against a table small enough to read. */
function fakeDb(challenge: { id: string; codeHash: string; attempts?: number; expiresAt?: number; used?: number }) {
  const row = {
    id: challenge.id,
    email: EMAIL,
    code_hash: challenge.codeHash,
    attempts: challenge.attempts ?? 0,
    expires_at: challenge.expiresAt ?? Math.floor(Date.now() / 1000) + 600,
    used: challenge.used ?? 0,
  };
  const users: { id: string; email: string; name: string | null }[] = [];
  const sessions: string[] = [];
  const statement = (sql: string) => {
    let params: unknown[] = [];
    const api = {
      bind: (...values: unknown[]) => {
        params = values;
        return api;
      },
      first: async () => (sql.includes("FROM email_challenges") ? { ...row } : (users[0] ?? null)),
      run: async () => {
        if (sql.startsWith("UPDATE email_challenges SET attempts")) row.attempts += 1;
        if (sql.startsWith("UPDATE email_challenges SET used")) {
          if (row.used === 1) return { meta: { changes: 0 } };
          row.used = 1;
        }
        if (sql.startsWith("INSERT INTO users")) {
          users.push({ id: String(params[0]), email: String(params[2]), name: null });
        }
        if (sql.startsWith("INSERT INTO sessions")) sessions.push(String(params[0]));
        return { meta: { changes: 1 } };
      },
      all: async () => ({ results: [] }),
    };
    return api;
  };
  return { db: { prepare: statement }, row, users, sessions };
}

async function challengeFor(id: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}:${code}`));
  return Buffer.from(new Uint8Array(signature)).toString("base64url");
}

const verify = async (db: unknown, code: string) => {
  const response = await emailVerify(
    new Request("https://account.example/v1/auth/email/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challengeId: "challenge-1", code }),
    }),
    { DB: db, STATE_SECRET: SECRET } as never,
    (body, status = 200) => new Response(JSON.stringify(body), { status }),
    (status, code, message) => new Response(JSON.stringify({ code, message }), { status }),
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
};

describe("normalizeCodeInput", () => {
  it("drops the hyphen the apps show and the spaces a person types", () => {
    expect(normalizeCodeInput("ABCD-2345")).toBe(CODE);
    expect(normalizeCodeInput(" abcd 2345 ")).toBe(CODE);
    expect(normalizeCodeInput(CODE)).toBe(CODE);
  });
});

describe("emailVerify", () => {
  it("accepts the code as the app shows it, with the hyphen between the groups", async () => {
    const { db, sessions } = fakeDb({ id: "challenge-1", codeHash: await challengeFor("challenge-1", CODE) });
    const answer = await verify(db, "ABCD-2345");
    expect(answer.status).toBe(200);
    expect(typeof answer.body.sessionToken).toBe("string");
    expect(sessions).toHaveLength(1);
  });

  it("still refuses a code that is not the one that was sent", async () => {
    const { db } = fakeDb({ id: "challenge-1", codeHash: await challengeFor("challenge-1", CODE) });
    const answer = await verify(db, "WXYZ-2345");
    expect(answer.status).toBe(400);
    expect(answer.body.code).toBe("invalid_code");
  });

  it("refuses a challenge that is already used", async () => {
    const { db } = fakeDb({ id: "challenge-1", codeHash: await challengeFor("challenge-1", CODE), used: 1 });
    expect((await verify(db, CODE)).body.code).toBe("invalid_code");
  });
});
