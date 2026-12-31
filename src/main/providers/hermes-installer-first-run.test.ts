import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HermesInstaller, privateEnvironmentCommitted } from "./hermes-installer";

const roots: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe("privateEnvironmentCommitted", () => {
  it("is false for a home with no environment and true once one is committed", async () => {
    const home = await mkdtemp(join(tmpdir(), "private-home-"));
    roots.push(home);
    expect(privateEnvironmentCommitted(home)).toBe(false);

    await mkdir(join(home, "installs", "abc", "environments", "def", "venv", "bin"), { recursive: true });
    await writeFile(join(home, "installs", "abc", "environments", "def", "venv", "bin", "python"), "");
    expect(privateEnvironmentCommitted(home)).toBe(true);
  });
});

describe.skipIf(process.platform === "win32")("a first launch prepares its environment before any start", () => {
  it("runs pm repair as its own run and reports progress instead of failing a start", async () => {
    const root = await mkdtemp(join(tmpdir(), "first-run-"));
    roots.push(root);
    const shared = join(root, ".hermes");
    const bin = join(shared, "hermes-agent", ".hermes", "bin");
    const state = join(root, "provider state");
    const privateHome = join(state, "hermes-home");
    vi.stubEnv("HOME", root);
    vi.stubEnv("HERMES_HOME", "");
    vi.stubEnv("DANI_DEX_HERMES_PATH", "");
    await mkdir(bin, { recursive: true });
    await mkdir(join(privateHome, "hermes-agent", ".git"), { recursive: true });
    await writeFile(
      join(bin, "hermes"),
      `#!/bin/sh
printf '%s\\n' "$*" >> "$DANI_HERMES_ROOT/calls"
mkdir -p "$HERMES_HOME/installs/x/environments/y/venv/bin"
: > "$HERMES_HOME/installs/x/environments/y/venv/bin/python"
exit 0
`,
      { mode: 0o700 },
    );

    const installer = new HermesInstaller({
      providerStateDirectory: state,
      downloadRoot: join(root, "downloads"),
      refreshProvider: () => Effect.void,
    });
    const phases: string[] = [];
    installer.on("status", () => {
      const phase = installer.status()?.phase;
      if (phase && phases.at(-1) !== phase) phases.push(phase);
    });
    try {
      installer.setProvider({ id: "dani", state: "not-installed", version: null, message: null });
      await vi.waitFor(() => expect(privateEnvironmentCommitted(privateHome)).toBe(true), {
        timeout: 20_000,
        interval: 50,
      });
      expect(await readFile(join(shared, "calls"), "utf8")).toContain("pm repair");
      expect(phases).toContain("downloading");
      expect(existsSync(join(state, "hermes-home", "install-stage.pid"))).toBe(false);
    } finally {
      await Effect.runPromise(installer.stop());
    }
  }, 30_000);
});
