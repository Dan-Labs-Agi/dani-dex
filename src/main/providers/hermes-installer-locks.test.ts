import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { clearStaleLock, staleLockPaths } from "./hermes-installer";

const roots: string[] = [];
const children: ReturnType<typeof spawn>[] = [];

afterEach(async () => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "harness-lock-"));
  roots.push(root);
  return root;
}

describe("staleLockPaths", () => {
  it("names the root lock and the locks of every install", async () => {
    const home = await tempRoot();
    await mkdir(join(home, "installs", "e38c65834eafdfad", "pm-runtime"), { recursive: true });

    expect(staleLockPaths(home)).toEqual([
      join(home, ".hermes-update-in-progress.lock"),
      join(home, "installs", "e38c65834eafdfad", ".install.lock"),
      join(home, "installs", "e38c65834eafdfad", "pm-runtime", ".prepare.lock"),
    ]);
  });

  it("names only the root lock before any install exists", async () => {
    const home = await tempRoot();
    expect(staleLockPaths(home)).toEqual([join(home, ".hermes-update-in-progress.lock")]);
  });
});

describe("clearStaleLock", () => {
  it("does nothing when there is no lock", async () => {
    const home = await tempRoot();
    await expect(clearStaleLock(join(home, "missing.lock"))).resolves.toBe("absent");
  });

  it("clears a lock nothing holds", async () => {
    const home = await tempRoot();
    const lock = join(home, ".install.lock");
    await writeFile(lock, "");
    if (process.platform === "win32") {
      // Windows decides by age, so an abandoned lock is one nothing has touched for half an hour.
      const old = new Date(Date.now() - 60 * 60_000);
      await utimes(lock, old, old);
    }

    await expect(clearStaleLock(lock)).resolves.toBe("cleared");
    expect(existsSync(lock)).toBe(false);
  });


  it("leaves a lock a live process holds", async () => {
    const home = await tempRoot();
    const lock = join(home, ".install.lock");
    await writeFile(lock, "");
    if (process.platform === "win32") {
      // Windows has no flock and no /usr/bin/python3; a lock nothing has touched is reported held.
      await expect(clearStaleLock(lock)).resolves.toBe("held");
      expect(existsSync(lock)).toBe(true);
      return;
    }
    const holder = spawn("/usr/bin/python3", [
      "-c",
      "import fcntl, os, sys, time\nfd = os.open(sys.argv[1], os.O_RDWR)\nfcntl.flock(fd, fcntl.LOCK_EX)\nprint('held', flush=True)\ntime.sleep(30)",
      lock,
    ]);
    children.push(holder);
    await new Promise<void>((done, fail) => {
      holder.stdout?.once("data", () => done());
      holder.once("error", fail);
    });

    await expect(clearStaleLock(lock)).resolves.toBe("held");
    expect(existsSync(lock)).toBe(true);
  }, 20_000);
});
