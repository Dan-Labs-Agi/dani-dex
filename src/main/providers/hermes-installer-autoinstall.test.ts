import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { teeLogLines } from "@dani-dex/logging";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveHermesCli } from "../../backend/process/cli";
import { prepareHermesBeforeFirstUse } from "../../backend/process/hermes-preparation";
import { digestOf, HARNESS_PATCH_DIRECTORY } from "./hermes-harness-patch";
import { HERMES_INSTALLER, HermesInstaller, shouldAutoInstallAgent } from "./hermes-installer";

const base = {
  supported: true,
  stopping: false,
  cliOverride: false,
  providerState: "not-installed",
  attempted: false,
  running: false,
};

describe("shouldAutoInstallAgent", () => {
  it("installs the moment the agent is known to be missing", () => {
    expect(shouldAutoInstallAgent(base)).toBe(true);
  });
  it("stays quiet once the agent is ready or the platform cannot run it", () => {
    expect(shouldAutoInstallAgent({ ...base, providerState: "ready" })).toBe(false);
    expect(shouldAutoInstallAgent({ ...base, supported: false })).toBe(false);
  });
  it("never fights a running install, a stopped installer or a configured CLI", () => {
    expect(shouldAutoInstallAgent({ ...base, running: true })).toBe(false);
    expect(shouldAutoInstallAgent({ ...base, stopping: true })).toBe(false);
    expect(shouldAutoInstallAgent({ ...base, cliOverride: true })).toBe(false);
  });
  it("tries once per run, so a failing install cannot become a download loop", () => {
    expect(shouldAutoInstallAgent({ ...base, attempted: true })).toBe(false);
  });
});

it.skipIf(process.platform === "win32")("reports failed private-home repair without retrying", async () => {
  const root = await mkdtemp(join(tmpdir(), "dani-dependency-test-"));
  const shared = join(root, ".hermes");
  const bin = join(shared, "hermes-agent", ".hermes", "bin");
  const state = join(root, "provider state");
  let refreshed = false;
  const installer = new HermesInstaller({
    providerStateDirectory: state,
    downloadRoot: join(root, "downloads"),
    refreshProvider: () =>
      Effect.sync(() => {
        refreshed = true;
      }),
  });
  try {
    vi.stubEnv("HOME", root);
    vi.stubEnv("HERMES_HOME", undefined);
    vi.stubEnv("DANI_DEX_HERMES_PATH", undefined);
    await mkdir(bin, { recursive: true });
    await writeFile(
      join(bin, "hermes"),
      `#!/bin/sh
printf '%s\\n' "$*" "$HERMES_HOME" >> "$DANI_HERMES_ROOT/calls"
exit 9
`,
      { mode: 0o700 },
    );
    const failed = {
      id: "dani",
      state: "error",
      version: HERMES_INSTALLER.version,
      message: "hermes: no dependency environment is committed for this install; run hermes pm repair",
    } as const;
    const finished = Promise.withResolvers<void>();
    installer.on("status", () => {
      if (installer.status()?.phase === "download-error") finished.resolve();
    });
    installer.setProvider(failed);
    await finished.promise;
    installer.setProvider(failed);
    expect(installer.status()?.phase).toBe("download-error");
    expect(await readFile(join(shared, "calls"), "utf8")).toBe(`pm repair\n${join(state, "hermes-home")}\n`);
    expect(refreshed).toBe(false);
  } finally {
    await Effect.runPromise(installer.stop());
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  }
});

describe.skipIf(process.platform === "win32")("prepareInstalledHarness", () => {
  const cleanups: (() => Promise<unknown>)[] = [];

  afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.unstubAllEnvs();
  });

  async function installedDani() {
    const root = await mkdtemp(join(tmpdir(), "dani-installed-test-"));
    cleanups.push(() => rm(root, { recursive: true, force: true }));
    const checkout = join(root, ".hermes", "hermes-agent");
    const privateHome = join(root, "state", "hermes-home");
    const downloadRoot = join(root, "downloads");
    const patches = join(root, "resources", HARNESS_PATCH_DIRECTORY);
    for (const folder of [join(checkout, ".hermes", "bin"), privateHome, downloadRoot, patches])
      await mkdir(folder, { recursive: true });
    const agent = join(checkout, "agent.txt");
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
        cwd: checkout,
        encoding: "utf8",
      });
    git("init", "-q");
    await writeFile(agent, "old\n");
    git("add", "agent.txt");
    git("commit", "-qm", "base");
    await writeFile(agent, "new\n");
    const body = git("diff");
    git("checkout", "--", "agent.txt");
    await writeFile(join(patches, "new.patch"), body);
    await writeFile(join(downloadRoot, `hermes-install-${HERMES_INSTALLER.version}.sh`), "");
    vi.stubEnv("HOME", root);
    vi.stubEnv("HERMES_HOME", undefined);
    vi.stubEnv("DANI_DEX_HERMES_PATH", undefined);
    const installer = new HermesInstaller({
      downloadRoot,
      providerStateDirectory: join(root, "state"),
      resourcesPath: join(root, "resources"),
      refreshProvider: () => Effect.void,
      harnessPatch: { base: git("rev-parse", "HEAD").trim(), file: "new.patch", sha256: digestOf(body) },
    });
    cleanups.push(() => Effect.runPromise(installer.stop()));
    const lines: string[] = [];
    const endLog = teeLogLines(["hermes-installer"], (line) => lines.push(line));
    cleanups.push(async () => endLog());
    const gateway = async (stopCommand: string) => {
      const child = spawn("sleep", ["60"], { stdio: "ignore" });
      const ended = new Promise((resolve) => child.once("exit", resolve));
      cleanups.push(async () => {
        child.kill("SIGKILL");
        await ended;
      });
      await writeFile(join(privateHome, "gateway.pid"), JSON.stringify({ pid: child.pid }));
      await writeFile(
        join(checkout, ".hermes", "bin", "hermes"),
        `#!/bin/sh\nprintf '%s ' "$*" "$HERMES_HOME" "$(cat '${agent}')" > '${root}/stopped'\n${stopCommand}\n`,
        { mode: 0o700 },
      );
      return child.pid;
    };
    return {
      root,
      checkout,
      downloadRoot,
      privateHome,
      installer,
      gateway,
      lines,
      text: () => readFile(agent, "utf8"),
    };
  }

  it("patches an unpatched install one time", async () => {
    const dani = await installedDani();
    await dani.installer.prepareInstalledHarness();
    await dani.installer.prepareInstalledHarness();
    expect(await dani.text()).toBe("new\n");
    expect(dani.lines).toEqual([expect.stringContaining("Applied the harness patch")]);
  });

  it("does not touch a Hermes that the person chose or installed", async () => {
    const dani = await installedDani();
    vi.stubEnv("DANI_DEX_HERMES_PATH", "/opt/hermes/bin/hermes");
    await dani.installer.prepareInstalledHarness();
    vi.stubEnv("DANI_DEX_HERMES_PATH", undefined);
    await rm(dani.downloadRoot, { recursive: true });
    await dani.installer.prepareInstalledHarness();
    expect(await dani.text()).toBe("old\n");
    expect(dani.lines).toEqual([]);
  });

  it("writes one log line and changes nothing when the person changed the checkout", async () => {
    const dani = await installedDani();
    await writeFile(join(dani.checkout, "agent.txt"), "mine\n");
    await dani.installer.prepareInstalledHarness();
    expect(await dani.text()).toBe("mine\n");
    expect(dani.lines).toEqual([expect.stringContaining("does not apply to this checkout")]);
  });

  it("ends the gateway of the app before it changes the checkout", async () => {
    const dani = await installedDani();
    const pid = await dani.gateway(
      `kill -9 "$(sed 's/[^0-9]//g' "$HERMES_HOME/gateway.pid")"; rm "$HERMES_HOME/gateway.pid"`,
    );
    expect(pid).toBeGreaterThan(1);
    await dani.installer.prepareInstalledHarness();
    expect(await readFile(join(dani.root, "stopped"), "utf8")).toBe(`gateway stop ${dani.privateHome} old `);
    expect(await dani.text()).toBe("new\n");
  });

  it("waits for a gateway that ends after the stop command", async () => {
    const dani = await installedDani();
    await dani.gateway(
      `pid="$(sed 's/[^0-9]//g' "$HERMES_HOME/gateway.pid")"; rm "$HERMES_HOME/gateway.pid"
(sleep 1; echo ended > '${dani.root}/ended'; kill -9 "$pid") </dev/null >/dev/null 2>&1 &`,
    );
    await dani.installer.prepareInstalledHarness();
    expect(await readFile(join(dani.root, "ended"), "utf8")).toBe("ended\n");
    expect(await dani.text()).toBe("new\n");
  });

  it("keeps the checkout while the gateway still works", async () => {
    const dani = await installedDani();
    await dani.gateway("exit 1");
    await dani.installer.prepareInstalledHarness();
    expect(await dani.text()).toBe("old\n");
    expect(dani.lines).toEqual([expect.stringContaining("still runs")]);
  });

  it("holds the first use of Hermes until the checkout is ready", async () => {
    const dani = await installedDani();
    const hermes = join(dani.checkout, ".hermes", "bin", "hermes");
    await writeFile(
      hermes,
      `#!/bin/sh\ncat '${join(dani.checkout, "agent.txt")}' > '${dani.root}/seen'\necho ${HERMES_INSTALLER.version}\n`,
      { mode: 0o700 },
    );
    prepareHermesBeforeFirstUse(() => dani.installer.prepareInstalledHarness());
    cleanups.push(async () => prepareHermesBeforeFirstUse(async () => undefined));
    await Effect.runPromise(resolveHermesCli({ systemCandidates: [hermes] }));
    expect(await readFile(join(dani.root, "seen"), "utf8")).toBe("new\n");
  });

  it("ends a repair with the patch applied", async () => {
    const dani = await installedDani();
    await writeFile(
      join(dani.checkout, ".hermes", "bin", "hermes"),
      `#!/bin/sh\ncat '${join(dani.checkout, "agent.txt")}' > '${dani.root}/repaired'\nexit 9\n`,
      { mode: 0o700 },
    );
    const finished = Promise.withResolvers<void>();
    dani.installer.on("status", () => {
      if (dani.installer.status()?.phase === "download-error") finished.resolve();
    });
    dani.installer.setProvider({
      id: "dani",
      state: "error",
      version: HERMES_INSTALLER.version,
      message: "hermes: no dependency environment is committed for this install; run hermes pm repair",
    });
    await finished.promise;
    expect(await readFile(join(dani.root, "repaired"), "utf8")).toBe("new\n");
  });
});
