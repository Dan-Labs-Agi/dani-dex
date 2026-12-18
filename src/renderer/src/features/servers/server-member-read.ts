/**
 * What the People panel asks for. Reading the member list is a right every member has, because the account directory
 * is what tells an invited person who else is on the host. Managing members and invitations stays with the owner and
 * admins, so those reads stay behind the managing right.
 */
export type MemberReadPlan = { readMembers: boolean; readInvites: boolean };

export function memberReadPlan(input: { canReachHost: boolean; canManage: boolean }): MemberReadPlan {
  return {
    readMembers: input.canReachHost,
    readInvites: input.canReachHost && input.canManage,
  };
}
