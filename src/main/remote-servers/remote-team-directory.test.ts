// @vitest-environment node

import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { CentralAuthOperationError } from "../account/central-auth-effects";
import { RemoteWorkflowError } from "../remote-service-effects";
import type { StoredRemoteServerView } from "./remote-server-store";
import {
  type RemoteControlPlaneTransport,
  RemoteTeamDirectory,
  type RemoteTeamDirectoryOptions,
} from "./remote-team-directory";

const SERVER_ID = "123e4567-e89b-42d3-a456-426614174000";
const API_URL = "https://auth.dani.danlab.dev/";

function server(): StoredRemoteServerView {
  return {
    id: SERVER_ID,
    name: "Test server",
    apiUrl: API_URL,
    fingerprint: "f".repeat(43),
    username: "owner",
    encryptedToken: "",
    remoteDesktopAvailable: false,
    role: "owner",
    transport: "webrtc-v2",
  };
}

function makeDirectory(sendInviteEmail: RemoteTeamDirectoryOptions["sendInviteEmail"]) {
  const revokeInvite = vi.fn((_inviteId: string) => Effect.void);
  const transport: RemoteControlPlaneTransport = {
    controlPlaneUrl: API_URL,
    listMembers: () => Effect.succeed([]),
    updateMember: () => Effect.void,
    removeMember: () => Effect.void,
    listInvites: () => Effect.succeed([]),
    createInvite: () =>
      Effect.succeed({
        inviteId: "inv-1",
        token: "t".repeat(32),
        expiresAt: 1_800_000_000_000,
        permanent: false,
        useCount: 0,
      }),
    revokeInvite,
  };
  const directory = new RemoteTeamDirectory({
    servers: { require: () => server() },
    request: () => Effect.die(new Error("The test should not reach the server request path.")),
    transport,
    isRegisteredThisComputer: () => false,
    allowLocalDevelopmentApiUrl: false,
    accountApiUrl: API_URL,
    sendInviteEmail,
  });
  return { directory, revokeInvite };
}

describe("RemoteTeamDirectory.createInvite", () => {
  it("keeps the invite and reports emailSent false when the invitation email fails", async () => {
    const { directory, revokeInvite } = makeDirectory(() =>
      Effect.fail(new CentralAuthOperationError({ cause: new Error("The mail service is down.") })),
    );
    const result = await Effect.runPromise(
      directory.createInvite(SERVER_ID, { role: "member", email: "sam@example.com" }),
    );
    expect(result.id).toBe("inv-1");
    expect(result.email).toBe("sam@example.com");
    expect(result.emailSent).toBe(false);
    expect(revokeInvite).not.toHaveBeenCalled();
  });

  it("reports emailSent true when the invitation email sends", async () => {
    const { directory, revokeInvite } = makeDirectory(() => Effect.void);
    const result = await Effect.runPromise(
      directory.createInvite(SERVER_ID, { role: "member", email: "sam@example.com" }),
    );
    expect(result.emailSent).toBe(true);
    expect(revokeInvite).not.toHaveBeenCalled();
  });

  it("leaves emailSent unset when no email is requested", async () => {
    const { directory, revokeInvite } = makeDirectory(() =>
      Effect.die(new Error("The test should not send an email.")),
    );
    const result = await Effect.runPromise(directory.createInvite(SERVER_ID, { role: "member" }));
    expect("emailSent" in result).toBe(false);
    expect(revokeInvite).not.toHaveBeenCalled();
  });
});

function makeLoopbackDirectory(options: {
  accountApiUrl: string;
  createInvite: () => Effect.Effect<{
    inviteId: string;
    token: string;
    expiresAt: number;
    permanent: boolean;
    useCount: number;
  }>;
}) {
  const transport: RemoteControlPlaneTransport = {
    controlPlaneUrl: "http://127.0.0.1:3100/",
    listMembers: () => Effect.succeed([]),
    updateMember: () => Effect.void,
    removeMember: () => Effect.void,
    listInvites: () => Effect.succeed([]),
    createInvite: () => options.createInvite(),
    revokeInvite: () => Effect.void,
  };
  return new RemoteTeamDirectory({
    servers: { require: () => server() },
    request: () => Effect.die(new Error("The test should not reach the server request path.")),
    transport,
    isRegisteredThisComputer: () => true,
    allowLocalDevelopmentApiUrl: false,
    accountApiUrl: options.accountApiUrl,
    sendInviteEmail: () => Effect.void,
  });
}

describe("RemoteTeamDirectory.createInvite link base", () => {
  it("builds the invitation link from the account service when the host answers only on loopback", async () => {
    const createInvite = vi.fn(() =>
      Effect.succeed({
        inviteId: "inv-2",
        token: "t".repeat(43),
        expiresAt: 1_800_000_000_000,
        permanent: false,
        useCount: 0,
      }),
    );
    const directory = makeLoopbackDirectory({ accountApiUrl: API_URL, createInvite });
    const result = await Effect.runPromise(
      directory.createInvite(SERVER_ID, { role: "member", email: "sam@example.com" }),
    );
    const link = new URL(result.inviteUrl);
    expect(link.origin).toBe("https://dani.danlab.dev");
    expect(link.pathname).toBe("/join");
    expect(link.searchParams.get("api")).toBe(API_URL);
    expect(link.searchParams.get("invite")).toBe("t".repeat(43));
    expect(createInvite).toHaveBeenCalledTimes(1);
  });

  it("refuses before the host creates an invitation when no reachable api exists", async () => {
    const createInvite = vi.fn(() =>
      Effect.succeed({
        inviteId: "inv-3",
        token: "t".repeat(43),
        expiresAt: 1_800_000_000_000,
        permanent: false,
        useCount: 0,
      }),
    );
    const directory = makeLoopbackDirectory({ accountApiUrl: "http://127.0.0.1:3100/", createInvite });
    const error = await Effect.runPromise(
      Effect.flip(directory.createInvite(SERVER_ID, { role: "member", email: "sam@example.com" })),
    );
    expect(error).toBeInstanceOf(RemoteWorkflowError);
    expect(createInvite).not.toHaveBeenCalled();
  });
});
