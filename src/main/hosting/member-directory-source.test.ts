import { describe, expect, it } from "vitest";
import { directoryMembersChanged, memberDirectorySource } from "./member-directory-source";

describe("where the members list comes from", () => {
  it("asks the account when the host has a server id", () => {
    expect(memberDirectorySource({ hostId: "host-1", usesAccountDirectory: true, hasRemoteList: true })).toBe(
      "account",
    );
  });

  it("names the case that used to hide an invited member", () => {
    expect(memberDirectorySource({ hostId: null, usesAccountDirectory: true, hasRemoteList: true })).toBe(
      "account-without-host-id",
    );
  });

  it("stays local for a development host or without a remote list", () => {
    expect(memberDirectorySource({ hostId: "host-1", usesAccountDirectory: false, hasRemoteList: true })).toBe("local");
    expect(memberDirectorySource({ hostId: "host-1", usesAccountDirectory: true, hasRemoteList: false })).toBe("local");
  });
});

describe("when the account's people differ from the stored ones", () => {
  const stored = [{ id: "membership-1", role: "owner", disabled: false }];

  it("says so when a person exists only on the account", () => {
    expect(directoryMembersChanged(stored, [...stored, { id: "membership-2", role: "member", disabled: false }])).toBe(
      true,
    );
  });

  it("stays quiet when nothing changed", () => {
    expect(directoryMembersChanged(stored, [...stored])).toBe(false);
  });
});
