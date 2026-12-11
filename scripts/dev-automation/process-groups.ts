import { readdirSync, readFileSync, readlinkSync } from "node:fs";
import { resolve, sep } from "node:path";

export interface ProcessTable {
  /** Process ids whose process group is `pgid`. */
  members(pgid: number): number[];
  cwd(pid: number): string | null;
}

/** Reads /proc. Only Linux can attribute a group this way; elsewhere the table lists no members. */
export const linuxProcessTable: ProcessTable = {
  members(pgid) {
    let entries: string[];
    try {
      entries = readdirSync("/proc");
    } catch {
      return [];
    }
    const found: number[] = [];
    for (const entry of entries) {
      if (!/^\d+$/u.test(entry)) continue;
      try {
        const stat = readFileSync(`/proc/${entry}/stat`, "utf8");
        // Fields after the ")" that closes the command name: state, ppid, pgrp.
        const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
        if (Number(fields[2]) === pgid) found.push(Number(entry));
      } catch {}
    }
    return found;
  },
  cwd(pid) {
    try {
      return readlinkSync(`/proc/${pid}/cwd`);
    } catch {
      return null;
    }
  },
};

/**
 * A process group whose leader is gone belongs to a stack when it has members and every one of
 * them runs inside the stack's project root. No members, or one outside the root, is not ours.
 */
export function groupRunsInProject(
  pgid: number,
  projectRoot: string,
  table: ProcessTable = linuxProcessTable,
): boolean {
  const root = resolve(projectRoot);
  const members = table.members(pgid);
  if (members.length === 0) return false;
  return members.every((pid) => {
    const cwd = table.cwd(pid);
    if (cwd === null) return false;
    const path = resolve(cwd);
    return path === root || path.startsWith(root + sep);
  });
}
