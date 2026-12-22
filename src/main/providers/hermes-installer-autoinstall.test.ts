import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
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
    vi.stubEnv("OPENBOT_HERMES_PATH", undefined);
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
