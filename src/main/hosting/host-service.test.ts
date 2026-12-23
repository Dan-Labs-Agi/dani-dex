// @vitest-environment node

import type { CentralAuthUser } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { RemoteWorkflowError } from "../remote-service-effects";
import type { RemoteDirectoryMember } from "../team-store";
import { HostService } from "./host-service";

type HostOptions = ConstructorParameters<typeof HostService>[0];

const IDENTITY = {
  serverId: "3f6b2a6e-4c7d-4f6e-8c1a-2b9d5e7f0a12",
  serverName: "Test server",
  fingerprint: "ZmFjZXRlc3RmaW5nZXJwcmludC0wMDAwMDAwMDAwMA",
  publicKey: "test-public-key",
  enabledOnLaunch: false,
  logoVersion: null,
  appearance: null,
};

const INVITE_TOKEN = "dGVzdC1pbnZpdGUtdG9rZW4tMDAwMDAwMDAwMDAwMDA";
const CONTROL_PLANE_URL = "https://auth.dani.danlab.dev";

function createdRemoteInvite(input: { permanent?: boolean }, expiresAt: number) {
  return {
    inviteId: "invite-1",
    token: INVITE_TOKEN,
    expiresAt,
    permanent: input.permanent === true,
    useCount: 0,
  };
}

function makeHost(overrides: Partial<HostOptions>): HostService {
  const options = {
    appVersion: "0.0.0-test",
    store: {
      getIdentity: () => IDENTITY,
      authenticate: () => null,
    },
    agents: {},
    agentsReady: () => Effect.void,
    skills: { listInstalledForChatTags: () => [] },
    sidebarLayout: { getSnapshot: () => null },
    mailbox: {},
    browser: {},
    getSignedInUser: () => null,
    redeemCentralTicket: () => Effect.succeed(null),
    remoteControlPlaneUrl: CONTROL_PLANE_URL,
    ...overrides,
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: test double over the host service options
  } as unknown as HostOptions;
  return new HostService(options);
}

describe("HostService.createInvite", () => {
  it("passes the invitation options, including the lifetime, through to the control plane", async () => {
    const expiresAt = Date.now() + 86_400_000;
    const createRemoteInvite = vi.fn((_hostId: string, input: { permanent?: boolean }) =>
      Effect.succeed(createdRemoteInvite(input, expiresAt)),
    );
    const host = makeHost({
      sendTeamInviteEmail: () => Effect.void,
      createRemoteInvite,
    });

    const permanentInvite = await Effect.runPromise(
      host.createInvite({ role: "member", email: "friend@example.com", permanent: true }),
    );
    expect(createRemoteInvite).toHaveBeenCalledWith(IDENTITY.serverId, {
      role: "member",
      email: "friend@example.com",
      permanent: true,
    });
    expect(permanentInvite.permanent).toBe(true);

    const singleUse = await Effect.runPromise(host.createInvite({ role: "admin" }));
    expect(createRemoteInvite).toHaveBeenLastCalledWith(IDENTITY.serverId, { role: "admin" });
    // The lifetime the control plane applied (24 hours for a single-use link) reaches the caller unchanged.
    expect(singleUse.expiresAt).toBe(new Date(expiresAt).toISOString());
  });

  it("keeps the invitation and marks the email as not sent when delivery fails", async () => {
    const expiresAt = Date.now() + 86_400_000;
    const createRemoteInvite = vi.fn((_hostId: string, input: { permanent?: boolean }) =>
      Effect.succeed(createdRemoteInvite(input, expiresAt)),
    );
    const revokeRemoteInvite = vi.fn(() => Effect.void);
    const sendTeamInviteEmail = vi.fn(() =>
      Effect.fail(new RemoteWorkflowError({ cause: new Error("Email delivery is unavailable.") })),
    );
    const host = makeHost({ sendTeamInviteEmail, createRemoteInvite, revokeRemoteInvite });

    const result = await Effect.runPromise(host.createInvite({ role: "member", email: "friend@example.com" }));

    expect(result.email).toBe("friend@example.com");
    expect(result.emailSent).toBe(false);
    expect(result.inviteUrl).toContain(`invite=${INVITE_TOKEN}`);
    expect(result.expiresAt).toBe(new Date(expiresAt).toISOString());
    expect(revokeRemoteInvite).not.toHaveBeenCalled();
  });

  it("marks the invitation email as sent when delivery succeeds", async () => {
    const expiresAt = Date.now() + 86_400_000;
    const createRemoteInvite = vi.fn((_hostId: string, input: { permanent?: boolean }) =>
      Effect.succeed(createdRemoteInvite(input, expiresAt)),
    );
    const revokeRemoteInvite = vi.fn(() => Effect.void);
    const sendTeamInviteEmail = vi.fn(() => Effect.void);
    const host = makeHost({ sendTeamInviteEmail, createRemoteInvite, revokeRemoteInvite });

    const result = await Effect.runPromise(host.createInvite({ role: "member", email: "friend@example.com" }));

    expect(result.emailSent).toBe(true);
    expect(sendTeamInviteEmail).toHaveBeenCalledWith({
      email: "friend@example.com",
      serverName: IDENTITY.serverName,
      inviteUrl: result.inviteUrl,
      role: "member",
    });
    expect(revokeRemoteInvite).not.toHaveBeenCalled();
  });

  it("leaves the email state unset for a link invitation", async () => {
    const expiresAt = Date.now() + 86_400_000;
    const createRemoteInvite = vi.fn((_hostId: string, input: { permanent?: boolean }) =>
      Effect.succeed(createdRemoteInvite(input, expiresAt)),
    );
    const sendTeamInviteEmail = vi.fn(() => Effect.void);
    const host = makeHost({ sendTeamInviteEmail, createRemoteInvite });

    const result = await Effect.runPromise(host.createInvite({ role: "member" }));

    expect(result.email).toBeNull();
    expect(result.emailSent).toBeUndefined();
    expect(sendTeamInviteEmail).not.toHaveBeenCalled();
  });
});

const REMOTE_MEMBER: RemoteDirectoryMember = {
  membershipId: "membership-1",
  email: "invited@example.com",
  name: "Invited",
  avatarUrl: null,
  role: "member",
  status: "active",
  createdAt: 1_700_000_000_000,
};

const ACCOUNT: CentralAuthUser = { id: "account-1", email: "owner@example.com", name: "Owner", avatarUrl: null };

function testStore<T extends object>(overrides: T): HostOptions["store"] {
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: test double over the team store
  return overrides as unknown as HostOptions["store"];
}

describe("HostService.configure", () => {
  it("registers the server as soon as it exists", async () => {
    const registerRemoteHost = vi.fn(
      (_input: Parameters<NonNullable<HostOptions["registerRemoteHost"]>>[0]) => Effect.void,
    );
    const host = makeHost({
      getSignedInUser: () => ACCOUNT,
      registerRemoteHost,
      store: testStore({
        getIdentity: () => IDENTITY,
        configureWithAccount: () => Effect.succeed(IDENTITY),
        getOwnerMemberId: () => "member-owner",
        getPendingKeyHandover: () => null,
        listMembers: () => [],
        listStoredMembers: () => [],
        syncRemoteDirectory: () => Effect.succeed([]),
      }),
    });

    await Effect.runPromise(host.configure({ serverName: IDENTITY.serverName }));

    expect(registerRemoteHost).toHaveBeenCalledTimes(1);
    expect(registerRemoteHost.mock.calls[0]?.[0]).toMatchObject({
      hostId: IDENTITY.serverId,
      ownerMembershipId: "member-owner",
    });
  });
});

describe("HostService.listMembers", () => {
  it("asks the account directory when the host has a server id", async () => {
    const listRemoteMembers = vi.fn((_hostId: string) => Effect.succeed([REMOTE_MEMBER]));
    const localList = vi.fn(() => []);
    const host = makeHost({
      listRemoteMembers,
      store: testStore({
        getIdentity: () => IDENTITY,
        listMembers: localList,
        listStoredMembers: () => [],
        syncRemoteDirectory: () => Effect.succeed([]),
      }),
    });

    const members = await Effect.runPromise(host.listMembers());

    expect(listRemoteMembers).toHaveBeenCalledWith(IDENTITY.serverId);
    expect(localList).not.toHaveBeenCalled();
    expect(members.map((member) => member.email)).toEqual(["invited@example.com"]);
  });

  it("reads the local table only when there is no server id to ask about", async () => {
    const listRemoteMembers = vi.fn((_hostId: string) => Effect.succeed([REMOTE_MEMBER]));
    const host = makeHost({
      listRemoteMembers,
      store: testStore({ getIdentity: () => null, listMembers: () => [] }),
    });

    await Effect.runPromise(host.listMembers());

    expect(listRemoteMembers).not.toHaveBeenCalled();
  });
});
