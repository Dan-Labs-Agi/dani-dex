import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyHarnessPatch,
  assertBaseCommit,
  assertPatchDigest,
  digestOf,
  HarnessPatchError,
  needsRebuild,
  patchInstalledHarness,
  readRecord,
} from "./hermes-harness-patch";

const run = promisify(execFile);

function firstArgument(argv: readonly string[]): string {
  const [command] = argv;
  if (command === undefined) throw new Error("The harness patch ran an empty command.");
  return command;
}

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await run("git", args, { cwd });
  return stdout.trim();
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "harness-patch-"));
  const checkout = join(root, "checkout");
  const installRoot = join(root, "install");
  const patchDirectory = join(root, "patch");
  await mkdir(checkout, { recursive: true });
  await mkdir(join(installRoot, "environments", "gen1", "workspace"), { recursive: true });
  await writeFile(join(installRoot, "environments", "gen1", "workspace", "stale.txt"), "old code\n");
  await mkdir(patchDirectory, { recursive: true });
  await git(checkout, ["init", "-q"]);
  await git(checkout, ["config", "user.email", "t@example.com"]);
  await git(checkout, ["config", "user.name", "t"]);
  // A runner whose global config converts line endings would make the patch and the checkout disagree.
  await git(checkout, ["config", "core.autocrlf", "false"]);
  await writeFile(join(checkout, "agent.txt"), "old\n");
  await git(checkout, ["add", "."]);
  await git(checkout, ["commit", "-qm", "base"]);
  const base = await git(checkout, ["rev-parse", "HEAD"]);
  await writeFile(join(checkout, "agent.txt"), "new\n");
  const patch = `${await git(checkout, ["diff"])}\n`;
  await writeFile(join(checkout, "agent.txt"), "old\n");
  await git(checkout, ["checkout", "--", "agent.txt"]);
  const file = "0001-test.patch";
  await writeFile(join(patchDirectory, file), patch);
  return {
    root,
    checkout,
    installRoot,
    patchDirectory,
    spec: { base, file, sha256: digestOf(patch) },
  };
}

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("harness patch record", () => {
  it("rebuilds when nothing was recorded or the shipped patch changed", () => {
    expect(needsRebuild(null, { base: "a", sha256: "b" })).toBe(true);
    expect(needsRebuild({ base: "a", sha256: "b", appliedAt: "" }, { base: "a", sha256: "b" })).toBe(false);
    expect(needsRebuild({ base: "a", sha256: "b", appliedAt: "" }, { base: "a", sha256: "c" })).toBe(true);
    expect(needsRebuild({ base: "a", sha256: "b", appliedAt: "" }, { base: "z", sha256: "b" })).toBe(true);
  });

  it("refuses a checkout at the wrong commit, naming both commits", () => {
    expect(() => assertBaseCommit("deadbeef", "b200f5bc")).toThrow(HarnessPatchError);
    expect(() => assertBaseCommit("deadbeef", "b200f5bc")).toThrow(/deadbeef.*b200f5bc/s);
    expect(() => assertBaseCommit("b200f5bc", "b200f5bc")).not.toThrow();
  });

  it("refuses a patch whose bytes do not match the recorded digest", () => {
    expect(() => assertPatchDigest("aaa", "bbb")).toThrow(/does not match its recorded sha256/);
  });
});

describe("applyHarnessPatch", () => {
  it("applies once, discards generations built from unpatched code, and records the digest", async () => {
    const f = await fixture();
    roots.push(f.root);
    const first = await applyHarnessPatch({
      checkout: f.checkout,
      installRoot: f.installRoot,
      patchDirectory: f.patchDirectory,
      patch: f.spec,
      run: (argv, options) =>
        run(firstArgument(argv), argv.slice(1), { cwd: options.cwd }).then(
          (r) => ({ code: 0, output: String(r.stdout) }),
          (error: { code?: number; stdout?: string; stderr?: string }) => ({
            code: error.code ?? 1,
            output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
          }),
        ),
    });
    expect(first.applied).toBe(true);
    expect(first.rebuiltGenerations).toBe(true);
    expect(await readFile(join(f.checkout, "agent.txt"), "utf8")).toBe("new\n");
    await expect(readFile(join(f.installRoot, "environments", "gen1", "workspace", "stale.txt"))).rejects.toThrow();
    expect((await readRecord(join(f.installRoot, "hermes-harness-patch.json")))?.sha256).toBe(f.spec.sha256);

    const second = await applyHarnessPatch({
      checkout: f.checkout,
      installRoot: f.installRoot,
      patchDirectory: f.patchDirectory,
      patch: f.spec,
      run: (argv, options) =>
        run(firstArgument(argv), argv.slice(1), { cwd: options.cwd }).then(
          (r) => ({ code: 0, output: String(r.stdout) }),
          (error: { code?: number; stdout?: string; stderr?: string }) => ({
            code: error.code ?? 1,
            output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
          }),
        ),
    });
    expect(second.applied).toBe(false);
    expect(second.rebuiltGenerations).toBe(false);
  });

  it("does not take a changed checkout for a patched one", async () => {
    const f = await fixture();
    roots.push(f.root);
    await writeFile(join(f.checkout, "agent.txt"), "mine\n");
    await expect(
      applyHarnessPatch({
        checkout: f.checkout,
        installRoot: f.installRoot,
        patchDirectory: f.patchDirectory,
        patch: f.spec,
        run: (argv, options) =>
          run(firstArgument(argv), argv.slice(1), { cwd: options.cwd }).then(
            (r) => ({ code: 0, output: String(r.stdout) }),
            (error: { code?: number; stderr?: string }) => ({ code: error.code ?? 1, output: error.stderr ?? "" }),
          ),
      }),
    ).rejects.toThrow(/does not apply to this checkout/);
    expect(await readRecord(join(f.installRoot, "hermes-harness-patch.json"))).toBeNull();
  });

  it("fails loudly when the checkout is at another commit", async () => {
    const f = await fixture();
    roots.push(f.root);
    await expect(
      applyHarnessPatch({
        checkout: f.checkout,
        installRoot: f.installRoot,
        patchDirectory: f.patchDirectory,
        patch: { ...f.spec, base: "b200f5bc60e31588ba2cb60e288029c4a54ba5fa" },
        run: (argv, options) =>
          run(firstArgument(argv), argv.slice(1), { cwd: options.cwd }).then(
            (r) => ({ code: 0, output: String(r.stdout) }),
            (error: { code?: number; stdout?: string; stderr?: string }) => ({
              code: error.code ?? 1,
              output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
            }),
          ),
      }),
    ).rejects.toThrow(/built for b200f5bc60/);
  });
});

describe("patchInstalledHarness", () => {
  async function installed() {
    const f = await fixture();
    roots.push(f.root);
    const written: string[][] = [];
    const update = (patch = f.spec, idle = async () => true) =>
      patchInstalledHarness({
        checkout: f.checkout,
        patchDirectory: f.patchDirectory,
        patch,
        idle,
        run: async (argv, options) => {
          // The apply now carries `-c key=value` pairs before the subcommand, so find it instead of
          // assuming its position.
          const apply = argv.indexOf("apply");
          if (apply > 0 && !argv.includes("--check")) written.push(argv.slice(apply + 1));
          return run(firstArgument(argv), argv.slice(1), { cwd: options.cwd }).then(
            (r) => ({ code: 0, output: String(r.stdout) }),
            (error: { code?: number; stderr?: string }) => ({ code: error.code ?? 1, output: error.stderr ?? "" }),
          );
        },
      });
    return { ...f, update, written, text: () => readFile(join(f.checkout, "agent.txt"), "utf8") };
  }

  it("applies the patch one time and keeps the prepared environments", async () => {
    const dani = await installed();
    expect(await dani.update()).toEqual({ applied: true, reason: null });
    expect(await dani.text()).toBe("new\n");
    expect(await dani.update()).toEqual({ applied: false, reason: null });
    expect(dani.written).toHaveLength(1);
    const kept = join(dani.installRoot, "environments", "gen1", "workspace", "stale.txt");
    expect(await readFile(kept, "utf8")).toBe("old code\n");
  });

  it("replaces an earlier form of the patch", async () => {
    const dani = await installed();
    await writeFile(join(dani.checkout, "agent.txt"), "first form\n");
    const body = `${await git(dani.checkout, ["diff"])}\n`;
    await writeFile(join(dani.patchDirectory, "earlier.patch"), body);
    const spec = { ...dani.spec, earlier: [{ file: "earlier.patch", sha256: digestOf(body) }] };
    expect(await dani.update(spec)).toEqual({ applied: true, reason: null });
    expect(await dani.text()).toBe("new\n");
    expect(await dani.update(spec)).toEqual({ applied: false, reason: null });
  });

  it("changes nothing in a checkout that the person changed", async () => {
    const dani = await installed();
    await writeFile(join(dani.checkout, "agent.txt"), "mine\n");
    const result = await dani.update();
    expect(result.applied).toBe(false);
    expect(result.reason).toMatch(/does not apply to this checkout/);
    expect(await dani.text()).toBe("mine\n");
    expect(dani.written).toEqual([]);
  });

  it("changes nothing in a checkout at another commit", async () => {
    const dani = await installed();
    await git(dani.checkout, ["commit", "-q", "--allow-empty", "-m", "newer"]);
    const result = await dani.update();
    expect(result.reason).toContain(`is built for ${dani.spec.base}`);
    expect(await dani.text()).toBe("old\n");
    expect(dani.written).toEqual([]);
  });

  it("waits for the next start while Hermes runs from the checkout", async () => {
    const dani = await installed();
    const result = await dani.update(dani.spec, async () => false);
    expect(result.reason).toMatch(/still runs/);
    expect(await dani.text()).toBe("old\n");
    expect(dani.written).toEqual([]);
  });
});
