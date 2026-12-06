import { describe, expect, it } from "vitest";

import { parseCreateTeamInvite } from "./server-inputs";

describe("parseCreateTeamInvite", () => {
  it("keeps a 24 hour single-use lifetime", () => {
    expect(parseCreateTeamInvite({ role: "member", expiresInSeconds: 86_400 })).toEqual({
      role: "member",
      expiresInSeconds: 86_400,
    });
  });

  it("rejects a permanent invitation with a lifetime", () => {
    expect(() => parseCreateTeamInvite({ role: "member", permanent: true, expiresInSeconds: 86_400 })).toThrow(
      "A permanent invitation has no lifetime.",
    );
  });

  it("rejects a lifetime outside the worker bounds", () => {
    expect(() => parseCreateTeamInvite({ role: "member", expiresInSeconds: 60 })).toThrow(
      "Invalid invitation lifetime.",
    );
    expect(() => parseCreateTeamInvite({ role: "member", expiresInSeconds: 31 * 24 * 60 * 60 })).toThrow(
      "Invalid invitation lifetime.",
    );
  });

  it("omits the lifetime when none is given", () => {
    expect(parseCreateTeamInvite({ role: "admin", email: "  a@b.co " })).toEqual({ role: "admin", email: "a@b.co" });
  });
});
