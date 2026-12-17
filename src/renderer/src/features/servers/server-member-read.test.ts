import { describe, expect, it } from "vitest";
import { memberReadPlan } from "./server-member-read";

describe("what the People panel asks for", () => {
  it("lets a plain member read the member list without letting them manage it", () => {
    expect(memberReadPlan({ canReachHost: true, canManage: false })).toEqual({
      readMembers: true,
      readInvites: false,
    });
  });

  it("asks for both reads when the viewer manages the server", () => {
    expect(memberReadPlan({ canReachHost: true, canManage: true })).toEqual({
      readMembers: true,
      readInvites: true,
    });
  });

  it("asks for nothing while the host cannot be reached", () => {
    expect(memberReadPlan({ canReachHost: false, canManage: true })).toEqual({
      readMembers: false,
      readInvites: false,
    });
  });
});
