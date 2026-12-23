import { createInviteUrl, isValidRemoteApiUrl, selfHostedApiOrigin } from "@dani-dex/contracts/invite-links";
import type {
  InviteSummary,
  TeamInviteSummary,
  TeamMemberSummary,
  UpdateTeamMemberInput,
} from "@dani-dex/contracts/ipc";
import { TEAM_API_ROUTES } from "@dani-dex/contracts/team-api-routes";
import { sourceText } from "@dani-dex/i18n/source";
import { Effect } from "effect";
import type { CentralAuthOperationError } from "../account/central-auth-effects";
import type { RemoteInviteRecord, RemoteMemberRecord } from "../account/central-auth-records";
import { RemoteRequest, RemoteWorkflowError, remoteDecode, toRemoteWorkflowError } from "../remote-service-effects";
import { decodeVoid } from "./remote-host-decoding";
import type { RemoteRequestFn } from "./remote-server-client";
import type { RemoteServerDirectory } from "./remote-server-store";
import { decodeInviteSummary, decodeTeamInvites, decodeTeamMember, decodeTeamMembers } from "./remote-team-decoding";

export interface RemoteControlPlaneTransport {
  readonly controlPlaneUrl: string;
  listMembers(hostId: string): Effect.Effect<RemoteMemberRecord[], RemoteWorkflowError>;
  updateMember(
    hostId: string,
    membershipId: string,
    role: "admin" | "member",
    reactivate?: boolean,
  ): Effect.Effect<void, RemoteWorkflowError>;
  removeMember(hostId: string, membershipId: string): Effect.Effect<void, RemoteWorkflowError>;
  listInvites(hostId: string): Effect.Effect<RemoteInviteRecord[], RemoteWorkflowError>;
  createInvite(
    hostId: string,
    input: { role: "admin" | "member"; email?: string; permanent?: boolean; expiresInSeconds?: number },
  ): Effect.Effect<
    { inviteId: string; token: string; expiresAt: number; permanent: boolean; useCount: number },
    RemoteWorkflowError
  >;
  revokeInvite(inviteId: string): Effect.Effect<void, RemoteWorkflowError>;
}

export interface RemoteTeamDirectoryOptions {
  servers: Pick<RemoteServerDirectory, "require">;
  request: RemoteRequestFn;
  transport: RemoteControlPlaneTransport | null;
  isRegisteredThisComputer: (serverId: string) => boolean;
  allowLocalDevelopmentApiUrl: boolean;
  accountApiUrl: string;
  sendInviteEmail: (input: {
    email: string;
    serverName: string;
    inviteUrl: string;
    role: "admin" | "member";
  }) => Effect.Effect<void, CentralAuthOperationError>;
}

export class RemoteTeamDirectory {
  readonly #servers: RemoteTeamDirectoryOptions["servers"];
  readonly #request: RemoteRequestFn;
  readonly #transport: RemoteControlPlaneTransport | null;
  readonly #isRegisteredThisComputer: RemoteTeamDirectoryOptions["isRegisteredThisComputer"];
  readonly #allowLocalDevelopmentApiUrl: boolean;
  readonly #accountApiUrl: string;
  readonly #sendInviteEmail: RemoteTeamDirectoryOptions["sendInviteEmail"];

  constructor(options: RemoteTeamDirectoryOptions) {
    this.#servers = options.servers;
    this.#request = options.request;
    this.#transport = options.transport;
    this.#isRegisteredThisComputer = options.isRegisteredThisComputer;
    this.#allowLocalDevelopmentApiUrl = options.allowLocalDevelopmentApiUrl;
    this.#accountApiUrl = options.accountApiUrl;
    this.#sendInviteEmail = options.sendInviteEmail;
  }

  readonly listMembers = Effect.fn("RemoteTeam.listMembers")(
    function* (
      this: RemoteTeamDirectory,
      serverId: string,
    ): Effect.fn.Return<TeamMemberSummary[], RemoteWorkflowError, RemoteRequest> {
      const transport = yield* remoteDecode(() => this.#controlPlaneFor(serverId));
      if (transport) {
        const members = yield* transport.listMembers(serverId);
        return members.map((member) => ({
          id: member.membershipId,
          username: member.email,
          email: member.email,
          name: member.name,
          avatarUrl: member.avatarUrl,
          role: member.role,
          createdAt: new Date(member.createdAt).toISOString(),
          disabled: member.status !== "active",
        }));
      }
      return yield* RemoteRequest.use((service) =>
        service.request(serverId, TEAM_API_ROUTES.team.members, decodeTeamMembers),
      );
    },
    (operation) => operation.pipe(Effect.provide(RemoteRequest.layer(this.#request))),
  ).bind(this);

  readonly updateMember = Effect.fn("RemoteTeam.updateMember")(
    function* (
      this: RemoteTeamDirectory,
      serverId: string,
      input: UpdateTeamMemberInput,
    ): Effect.fn.Return<TeamMemberSummary, RemoteWorkflowError, RemoteRequest> {
      const transport = yield* remoteDecode(() => this.#controlPlaneFor(serverId));
      if (transport) {
        const members = yield* this.listMembers(serverId);
        const current = members.find((member) => member.id === input.memberId);
        if (!current || current.role === "owner")
          return yield* new RemoteWorkflowError({ cause: new Error(sourceText("error.host.memberNotFound")) });
        if (input.disabled) yield* transport.removeMember(serverId, input.memberId);
        else {
          const role = input.role ?? current.role;
          yield* transport.updateMember(serverId, input.memberId, role, input.disabled === false);
        }
        const updatedMembers = yield* this.listMembers(serverId);
        const updated = updatedMembers.find((member) => member.id === input.memberId);
        if (!updated)
          return yield* new RemoteWorkflowError({ cause: new Error(sourceText("error.host.memberNotFound")) });
        return updated;
      }
      return yield* RemoteRequest.use((service) =>
        service.request(serverId, TEAM_API_ROUTES.team.member(input.memberId), decodeTeamMember, {
          method: "PATCH",
          body: { role: input.role, disabled: input.disabled },
        }),
      );
    },
    (operation) => operation.pipe(Effect.provide(RemoteRequest.layer(this.#request))),
  ).bind(this);

  readonly removeMember = Effect.fn("RemoteTeam.removeMember")(
    function* (this: RemoteTeamDirectory, serverId: string, memberId: string) {
      const transport = yield* remoteDecode(() => this.#controlPlaneFor(serverId));
      if (transport) return yield* transport.removeMember(serverId, memberId);
      return yield* RemoteRequest.use((service) =>
        service.request(serverId, TEAM_API_ROUTES.team.member(memberId), decodeVoid, { method: "DELETE" }),
      );
    },
    (operation) => operation.pipe(Effect.provide(RemoteRequest.layer(this.#request))),
  ).bind(this);

  readonly listInvites = Effect.fn("RemoteTeam.listInvites")(
    function* (
      this: RemoteTeamDirectory,
      serverId: string,
    ): Effect.fn.Return<TeamInviteSummary[], RemoteWorkflowError, RemoteRequest> {
      const transport = yield* remoteDecode(() => this.#controlPlaneFor(serverId));
      if (transport) {
        const invites = yield* transport.listInvites(serverId);
        return invites
          .filter((invite) => invite.revokedAt === null)
          .map((invite) => ({
            id: invite.inviteId,
            role: invite.role,
            expiresAt: new Date(invite.expiresAt).toISOString(),
            usedAt: invite.usedAt === null ? null : new Date(invite.usedAt).toISOString(),
            email: invite.email,
            permanent: invite.permanent,
            useCount: invite.useCount,
          }));
      }
      return yield* RemoteRequest.use((service) =>
        service.request(serverId, TEAM_API_ROUTES.team.invites, decodeTeamInvites),
      );
    },
    (operation) => operation.pipe(Effect.provide(RemoteRequest.layer(this.#request))),
  ).bind(this);

  readonly revokeInvite = Effect.fn("RemoteTeam.revokeInvite")(
    function* (this: RemoteTeamDirectory, serverId: string, inviteId: string) {
      const transport = yield* remoteDecode(() => this.#controlPlaneFor(serverId));
      if (transport) return yield* transport.revokeInvite(inviteId);
      return yield* RemoteRequest.use((service) =>
        service.request(serverId, TEAM_API_ROUTES.team.invite(inviteId), decodeVoid, { method: "DELETE" }),
      );
    },
    (operation) => operation.pipe(Effect.provide(RemoteRequest.layer(this.#request))),
  ).bind(this);

  readonly createInvite = Effect.fn("RemoteTeam.createInvite")(
    function* (
      this: RemoteTeamDirectory,
      serverId: string,
      input: { role: "admin" | "member"; email?: string; permanent?: boolean; expiresInSeconds?: number },
    ): Effect.fn.Return<InviteSummary, RemoteWorkflowError, RemoteRequest> {
      const server = yield* remoteDecode(() => this.#servers.require(serverId));
      const transport = yield* remoteDecode(() => this.#controlPlaneFor(serverId));
      if (transport) {
        if (!server.fingerprint)
          return yield* new RemoteWorkflowError({ cause: new Error(sourceText("error.remote.inviteNeedsConnection")) });
        if (input.email && selfHostedApiOrigin(transport.controlPlaneUrl))
          return yield* new RemoteWorkflowError({
            cause: new Error(sourceText("error.remote.selfHostedInviteNoEmail")),
          });
        // The invitation link has to resolve for the person who receives it. A server hosted on
        // this computer answers only on loopback, so its link is built against the account service
        // instead, and the link is proven buildable before the host creates any invitation.
        const linkApiUrl = isValidRemoteApiUrl(transport.controlPlaneUrl, {
          allowLocalDevelopmentApiUrl: this.#allowLocalDevelopmentApiUrl,
          selfHostedApiOrigin: selfHostedApiOrigin(transport.controlPlaneUrl),
        })
          ? transport.controlPlaneUrl
          : this.#accountApiUrl;
        const linkOptions = {
          allowLocalDevelopmentApiUrl: this.#allowLocalDevelopmentApiUrl,
          selfHostedApiOrigin: selfHostedApiOrigin(linkApiUrl),
        };
        if (!isValidRemoteApiUrl(linkApiUrl, linkOptions))
          return yield* new RemoteWorkflowError({
            cause: new Error(sourceText("error.host.publishBeforeInvite")),
          });
        yield* remoteDecode(() =>
          createInviteUrl(
            { apiUrl: linkApiUrl, serverId, fingerprint: server.fingerprint, token: "x".repeat(32) },
            linkOptions,
          ),
        );
        const invite = yield* transport.createInvite(serverId, input);
        const result: InviteSummary = yield* remoteDecode(() => ({
          id: invite.inviteId,
          role: input.role,
          expiresAt: new Date(invite.expiresAt).toISOString(),
          usedAt: null,
          email: input.email ?? null,
          permanent: invite.permanent,
          useCount: invite.useCount,
          inviteUrl: createInviteUrl(
            {
              apiUrl: linkApiUrl,
              serverId,
              fingerprint: server.fingerprint,
              token: invite.token,
            },
            linkOptions,
          ),
        }));
        const email = input.email;
        if (email) {
          result.emailSent = yield* this.#sendInviteEmail({
            email,
            serverName: server.name,
            inviteUrl: result.inviteUrl,
            role: input.role,
          }).pipe(
            toRemoteWorkflowError,
            Effect.as(true),
            Effect.catch(() => Effect.succeed(false)),
          );
        }
        return result;
      }
      if (input.permanent)
        return yield* new RemoteWorkflowError({
          cause: new Error(sourceText("error.remote.permanentInviteUnsupported")),
        });
      return yield* RemoteRequest.use((service) =>
        service.request(serverId, TEAM_API_ROUTES.team.invites, decodeInviteSummary, { method: "POST", body: input }),
      );
    },
    (operation) => operation.pipe(Effect.provide(RemoteRequest.layer(this.#request))),
  ).bind(this);

  #controlPlaneFor(serverId: string): RemoteControlPlaneTransport | null {
    const server = this.#servers.require(serverId);
    return server.transport === "webrtc-v2" || this.#isRegisteredThisComputer(server.id) ? this.#transport : null;
  }
}
