import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  processIsAlive,
  singleInstanceExitMessage,
  singleInstanceOwner,
  singleInstanceOwnerPid,
} from "./single-instance-owner";

const roots: string[] = [];
function dataFolder(): string {
  const root = mkdtempSync(join(tmpdir(), "dani-single-instance-"));
  roots.push(root);
  return root;
}
function writeLock(root: string, pid: string): void {
  symlinkSync(`${hostname()}-${pid}`, join(root, "SingletonLock"));
}
/** A pid that has ended: the test's own child, waited for, so the OS has released it. */
function deadPid(): number {
  const child = spawnSync(process.execPath, ["-e", "0"]);
  return child.pid ?? 999_999;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("a record on disk is a claim, not a fact", () => {
  it("reports no owner when there is no lock", () => {
    expect(singleInstanceOwner(dataFolder())).toEqual({ state: "absent" });
    expect(singleInstanceOwnerPid(dataFolder())).toBeNull();
  });

  it("believes a lock only when the process it names is alive", () => {
    const root = dataFolder();
    writeLock(root, String(process.pid));
    expect(singleInstanceOwner(root)).toEqual({ state: "live", pid: process.pid });
    expect(singleInstanceOwnerPid(root)).toBe(process.pid);
  });

  it("calls a lock whose process has ended stale, and names the pid it found", () => {
    const root = dataFolder();
    const pid = deadPid();
    expect(processIsAlive(pid)).toBe(false);
    writeLock(root, String(pid));
    expect(singleInstanceOwner(root)).toEqual({ state: "stale", pid });
    // A stale lock is not an owner to wait for: nothing reads it as a live process.
    expect(singleInstanceOwnerPid(root)).toBeNull();
  });

  it("treats a lock naming another host as no record at all", () => {
    const root = dataFolder();
    symlinkSync(`some-other-host-1234`, join(root, "SingletonLock"));
    expect(singleInstanceOwner(root)).toEqual({ state: "absent" });
  });

  it("says the truth about a stale lock instead of naming a live process", () => {
    const stale = singleInstanceExitMessage({ state: "stale", pid: 4242 });
    expect(stale).toContain("has ended");
    expect(stale).not.toContain("uses this data folder");
    expect(singleInstanceExitMessage({ state: "live", pid: 4242 })).toContain("process 4242");
  });

  it("never calls pid 0 or a negative pid alive", () => {
    expect(processIsAlive(0)).toBe(false);
    expect(processIsAlive(-1)).toBe(false);
  });
});
