// @vitest-environment node

import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { TeamClientFetch } from "./index";
import { RemoteTeamDirectoryClient } from "./remote-directory";

const API_URL = "https://auth.dani.danlab.dev/";
const HOST = {
  hostId: "123e4567-e89b-42d3-a456-426614174000",
  devicePublicKey: "d".repeat(43),
  name: "Test server",
};

function makeClient(emailStatus: number) {
  const calls: { method: string; path: string }[] = [];
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: test double over fetch
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ method: init?.method ?? "GET", path: url.pathname });
    if (url.pathname.endsWith("/invites") && init?.method === "POST")
      return Response.json({ inviteId: "inv-1", token: "t".repeat(32), expiresAt: 1_800_000_000_000 });
    if (url.pathname.endsWith("/v1/team-invitations/email"))
      return Response.json(emailStatus < 400 ? {} : { message: "The mail service is down." }, { status: emailStatus });
    return Response.json({ message: "Unexpected request." }, { status: 404 });
  }) as TeamClientFetch;
  const client = new RemoteTeamDirectoryClient({
    apiUrl: API_URL,
    authentication: { kind: "browser" },
    fetch: fetchMock,
    verifyHostKeySignature: () => Effect.succeed(true),
  });
  return { client, calls };
}

describe("RemoteTeamDirectoryClient.sendInviteEmail", () => {
  it("keeps the invite and reports emailSent false when the invitation email fails", async () => {
    const { client, calls } = makeClient(500);
    const result = await Effect.runPromise(client.sendInviteEmail(HOST, { role: "member", email: "sam@example.com" }));
    expect(result.inviteId).toBe("inv-1");
    expect(result.inviteUrl).toContain("invite=");
    expect(result.emailSent).toBe(false);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("reports emailSent true when the invitation email sends", async () => {
    const { client, calls } = makeClient(200);
    const result = await Effect.runPromise(client.sendInviteEmail(HOST, { role: "member", email: "sam@example.com" }));
    expect(result.emailSent).toBe(true);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });
});

describe("RemoteTeamDirectoryClient.createInvite", () => {
  it("leaves emailSent unset when no email is requested", async () => {
    const { client } = makeClient(200);
    const result = await Effect.runPromise(client.createInvite(HOST, { role: "member" }));
    expect("emailSent" in result).toBe(false);
  });
});
