import { describe, expect, it } from "vitest";
import { groupRunsInProject, type ProcessTable } from "./process-groups";

const table = (members: Record<number, number[]>, cwds: Record<number, string | null>): ProcessTable => ({
  members: (pgid) => members[pgid] ?? [],
  cwd: (pid) => cwds[pid] ?? null,
});

describe("groupRunsInProject", () => {
  it("accepts a group whose members all run inside the project", () => {
    const t = table({ 6304: [6304, 6310] }, { 6304: "/home/dani/dani-dex", 6310: "/home/dani/dani-dex/apps/api" });
    expect(groupRunsInProject(6304, "/home/dani/dani-dex", t)).toBe(true);
  });

  it("refuses a group with a member outside the project", () => {
    const t = table({ 6304: [6304, 6310] }, { 6304: "/home/dani/dani-dex", 6310: "/home/dani/other" });
    expect(groupRunsInProject(6304, "/home/dani/dani-dex", t)).toBe(false);
  });

  it("refuses a sibling folder that only shares the prefix", () => {
    const t = table({ 1: [1] }, { 1: "/home/dani/dani-dex-old" });
    expect(groupRunsInProject(1, "/home/dani/dani-dex", t)).toBe(false);
  });

  it("refuses a group with no members or an unreadable cwd", () => {
    expect(groupRunsInProject(9, "/p", table({}, {}))).toBe(false);
    expect(groupRunsInProject(9, "/p", table({ 9: [9] }, { 9: null }))).toBe(false);
  });
});
