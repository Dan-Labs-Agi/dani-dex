// @vitest-environment node

import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderRuntimeSnapshot } from "@dani-dex/contracts/ipc";
import { teeLogLines } from "@dani-dex/logging";
import { afterEach, assert, describe, expect, it } from "vitest";
import { runCauseEffect } from "../../backend/effect-boundary";
import { ProviderRuntimeManager } from "./provider-runtime-manager";

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

describe("provider runtime failure log", () => {
  it("names the stage and version, and keeps secrets and the home directory out of the line", async () => {
    const root = await mkdtemp(join(tmpdir(), "dani-dex-runtime-failure-log-"));
    cleanups.push(() => rm(root, { recursive: true, force: true }));
    const lines: string[] = [];
    cleanups.push(teeLogLines(["provider-runtimes"], (line) => lines.push(line)));
    const secret = "sk-ant-0123456789abcdef";
    const manager = new ProviderRuntimeManager({
      root,
      platform: "linux",
      architecture: "x64",
      availableDiskBytes: async () => Number.MAX_SAFE_INTEGER,
      fetchImpl: async () => {
        throw new TypeError("fetch failed", {
          cause: new Error(`open ${join(homedir(), "proxy.conf")} failed with apiKey=${secret}`),
        });
      },
    });
    cleanups.push(() => runCauseEffect(manager.stop()));
    const failed = new Promise<ProviderRuntimeSnapshot>((resolve) => {
      manager.on("status", (snapshot) => {
        if (snapshot.providers.antigravity.phase === "download-error") resolve(snapshot);
      });
    });

    await runCauseEffect(manager.download("antigravity"));
    await failed;

    const line = lines.find((entry) => entry.includes("Provider runtime update failed."));
    assert(line !== undefined);
    expect(line).toContain('"runtime":"antigravity"');
    expect(line).toContain('"stage":"download"');
    expect(line).toMatch(/"version":"[^"]+"/u);
    // The line redacts the home directory to ~. Windows writes a backslash after it, and the redaction
    // leaves a doubled separator there, so compare on the path with separators collapsed.
    expect(line.replaceAll("\\", "/").replaceAll("//", "/")).toContain("~/proxy.conf");
    expect(line).not.toContain(homedir());
    expect(line).not.toContain(secret);
    expect(line).not.toContain('"stack"');
  });
});
