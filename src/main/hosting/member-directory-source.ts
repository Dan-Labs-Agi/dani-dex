import { isAvatarColor } from "@dani-dex/contracts/ipc";
import type { RemoteMemberRecord } from "../account/central-auth-records";

/**
 * Where the members list comes from. The account directory is the source of truth whenever the app is not a local
 * development host, so a host without a server id cannot show the people who accepted an invitation: their record
 * lives in the account, and nothing on this side would ever look it up. That case gets a name of its own instead of
 * sliding quietly into the local member table.
 */
export type MemberDirectorySource = "account" | "local" | "account-without-host-id";

export function memberDirectorySource(input: {
  hostId: string | null;
  usesAccountDirectory: boolean;
  hasRemoteList: boolean;
}): MemberDirectorySource {
  if (!input.usesAccountDirectory || !input.hasRemoteList) return "local";
  return input.hostId ? "account" : "account-without-host-id";
}

/** The account directory record, shaped the way the members list expects it. */
export function directoryMemberRecords(members: readonly RemoteMemberRecord[]) {
  return members.map((member) => ({
    id: member.membershipId,
    username: member.email,
    email: member.email,
    name: member.name,
    avatarUrl: member.avatarUrl,
    ...(isAvatarColor(member.chatColor) ? { chatColor: member.chatColor } : {}),
    role: member.role,
    createdAt: new Date(member.createdAt).toISOString(),
    disabled: member.status !== "active",
  }));
}

/** Says so once when a host cannot show invited people because it has no server id of its own. */
export function warnAccountWithoutHostId(source: MemberDirectorySource, warn: (message: string) => void): void {
  if (source === "account-without-host-id")
    warn("This host has no server id, so people who accepted an invitation cannot appear in People.");
}

/** True when the account's people differ from the ones this host stored, so presence has to be sent again. */
export function directoryMembersChanged(
  before: readonly { id: string; role: string; disabled?: boolean; chatColor?: string | null }[],
  after: readonly { id: string; role: string; disabled?: boolean; chatColor?: string | null }[],
): boolean {
  if (before.length !== after.length) return true;
  return before.some((member) => {
    const next = after.find((candidate) => candidate.id === member.id);
    return (
      next === undefined ||
      next.role !== member.role ||
      next.disabled !== member.disabled ||
      next.chatColor !== member.chatColor
    );
  });
}
