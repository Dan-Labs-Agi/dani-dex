import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cuaDriverSource, loadCuaDriverLock, parseCuaDriverLock } from "./cua-driver-source";

const lockPath = join(process.cwd(), "native-runtime.lock.json");

describe("cua-driver download source", () => {
  it("turns the pinned release asset into something the runtime can fetch", async () => {
    const lock = await loadCuaDriverLock(lockPath);
    const source = cuaDriverSource(lock, "darwin-arm64");

    expect(source.url).toBe(
      `${lock.repository}/releases/download/${encodeURIComponent(lock.tag)}/${encodeURIComponent(
        lock.artifacts["darwin-arm64"].asset,
      )}`,
    );
    expect(source.sha256).toBe(lock.artifacts["darwin-arm64"].assetSha256);
    expect(source.bytes).toBe(lock.artifacts["darwin-arm64"].downloadBytes);
    expect(source.archive).toBe(true);
    expect(source.fileName).toBe(lock.artifacts["darwin-arm64"].asset);
  });

  it("has a complete pin for every target it can run on", async () => {
    const lock = await loadCuaDriverLock(lockPath);
    for (const source of [
      cuaDriverSource(lock, "darwin-arm64"),
      cuaDriverSource(lock, "darwin-x64"),
      cuaDriverSource(lock, "linux-x64"),
      cuaDriverSource(lock, "linux-arm64"),
      cuaDriverSource(lock, "win32-x64"),
    ]) {
      expect(source.sha256).toMatch(/^[0-9a-f]{64}$/u);
      expect(source.bytes).toBeGreaterThan(0);
      expect(source.url.startsWith(lock.repository)).toBe(true);
    }
  });

  it("refuses a lock that names no cuaDriver entry", () => {
    expect(() => parseCuaDriverLock({})).toThrow(/no cuaDriver entry/u);
  });

  it("refuses a lock with an incomplete checksum rather than downloading something unchecked", () => {
    expect(() =>
      parseCuaDriverLock({
        cuaDriver: {
          repository: "https://github.com/trycua/cua",
          tag: "cua-driver-rs-v0.1.0",
          version: "0.1.0",
          artifacts: {
            "darwin-arm64": { asset: "cua-driver.tar.gz", assetSha256: "abc", downloadBytes: 10 },
            "darwin-x64": { asset: "a", assetSha256: "a".repeat(64), downloadBytes: 1 },
            "linux-x64": { asset: "a", assetSha256: "a".repeat(64), downloadBytes: 1 },
            "linux-arm64": { asset: "a", assetSha256: "a".repeat(64), downloadBytes: 1 },
            "win32-x64": { asset: "a", assetSha256: "a".repeat(64), downloadBytes: 1 },
          },
        },
      }),
    ).toThrow(/no complete sha256 for the darwin-arm64 cua-driver asset/u);
  });
});
