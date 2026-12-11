// biome-ignore-all lint/suspicious/noExplicitAny: D1 rows are untyped in this service
// biome-ignore-all lint/nursery/noUnsafeTypeAssertion: D1 rows are untyped in this service
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { handleRemote } from "./remote";
import { handleRemoteInvites } from "./remote-invites";

const HOST_ID = "11111111-2222-4333-8444-555555555555";

function d1(db: DatabaseSync) {
  return {
    prepare(sql: string) {
      const statement = (values: unknown[]) => ({
        first: async () => (db.prepare(sql).get(...(values as never[])) as never) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...(values as never[])) as never[] }),
        run: async () => db.prepare(sql).run(...(values as never[])),
      });
      return { ...statement([]), bind: (...values: unknown[]) => statement(values) };
    },
  };
}

interface TicketClaims {
  hostId: string;
  userId: string;
  membershipId: string;
  role: string;
}

function claims(ticket: string): TicketClaims {
  const body = ticket.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
}

let env: any;

const call = async (uid: string, method: string, path: string, body?: unknown) => {
  const url = new URL(path, "https://auth.dani.danlab.dev");
  const req = new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const res = (await handleRemote(req.clone(), env, url, uid, "")) ?? (await handleRemoteInvites(req, env, url, uid));
  if (!res) throw new Error(`unrouted ${method} ${path}`);
  return { status: res.status, body: (await res.json()) as any };
};

beforeEach(async () => {
  const db = new DatabaseSync(":memory:");
  const dir = join(__dirname, "..", "migrations");
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(join(dir, file), "utf8"));
  const insertUser = db.prepare("INSERT INTO users(id,google_sub,email,name,created_at) VALUES(?,?,?,?,0)");
  insertUser.run("dan", "g-dan", "dan@example.com", "Dan");
  insertUser.run("friend", "g-friend", "friend@example.com", "Friend");
  insertUser.run("stranger", "g-stranger", "stranger@example.com", "Stranger");
  db.prepare(
    "INSERT INTO remote_hosts(host_id,user_id,name,membership_id,device_public_key,created_at) VALUES(?,?,?,?,?,0)",
  ).run(HOST_ID, "dan", "Dan's computer", "owner-membership", "host-key");
  const key = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
  ])) as CryptoKeyPair;
  env = { DB: d1(db), REMOTE_TICKET_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey("jwk", key.privateKey)) };
});

async function connectAs(uid: string) {
  const session = await call(uid, "POST", "/v2/remote/sessions/", { hostId: HOST_ID });
  if (session.status !== 200) return session;
  return call(uid, "POST", `/v2/remote/sessions/${session.body.sessionId}/ticket`, { clientPublicKey: "client-key" });
}

describe("invited people reach the host", () => {
  it("gives an accepted friend a member ticket and refuses it after revocation", async () => {
    const created = await call("dan", "POST", `/v2/remote/hosts/${HOST_ID}/invites`, { role: "member" });
    expect(created.status).toBe(200);
    const preview = await call("friend", "POST", "/v2/remote/invites/preview", { token: created.body.token });
    expect(preview.body).toMatchObject({ hostId: HOST_ID, hostName: "Dan's computer", devicePublicKey: "host-key" });
    const accepted = await call("friend", "POST", "/v2/remote/invites/accept", { token: created.body.token });
    expect(accepted.body).toMatchObject({ hostId: HOST_ID, role: "member" });

    const ticket = await connectAs("friend");
    expect(ticket.status).toBe(200);
    expect(claims(ticket.body.ticket)).toMatchObject({
      hostId: HOST_ID,
      userId: "friend",
      membershipId: accepted.body.membershipId,
      role: "member",
    });

    await call("dan", "DELETE", `/v2/remote/hosts/${HOST_ID}/members/${accepted.body.membershipId}`);
    const revoked = await connectAs("friend");
    expect(revoked.status).toBe(404);
    expect(revoked.body.error.code).toBe("host_not_found");
  });

  it("keeps the owner ticket and refuses a stranger", async () => {
    const owner = await connectAs("dan");
    expect(claims(owner.body.ticket)).toMatchObject({ role: "owner", membershipId: "owner-membership" });
    expect((await connectAs("stranger")).status).toBe(404);
  });

  it("answers invitation failures in the shape the app reads", async () => {
    const created = await call("dan", "POST", `/v2/remote/hosts/${HOST_ID}/invites`, {
      role: "member",
      email: "friend@example.com",
    });
    const wrong = await call("stranger", "POST", "/v2/remote/invites/accept", { token: created.body.token });
    expect(wrong.status).toBe(403);
    expect(wrong.body.error).toEqual({
      code: "invitation_email_mismatch",
      message: expect.stringContaining("different email"),
    });
  });
});
