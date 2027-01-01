import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDeferredArtifactManager,
  cuaDriverTargetKey,
  deferredArtifactDirectory,
  deferredArtifactsRoot,
  ensureCuaDriver,
} from "./deferred-artifacts-runtime";

const payload = Buffer.from("cua-driver-archive-bytes");
const digest = createHash("sha256").update(payload).digest("hex");

describe("deferred artifacts runtime", () => {
  let userData: string;

  beforeEach(async () => {
    userData = await mkdtemp(join(tmpdir(), "deferred-runtime-"));
  });

  afterEach(async () => {
    await rm(userData, { recursive: true, force: true });
  });

  it("keeps each profile's artifacts under its own user data directory", () => {
    expect(deferredArtifactsRoot(userData)).toBe(join(userData, "deferred-artifacts"));
    expect(deferredArtifactDirectory(userData, "cua-driver")).toBe(join(userData, "deferred-artifacts", "cua-driver"));
  });

  it("names the targets the pin actually publishes", () => {
    expect(cuaDriverTargetKey("darwin", "arm64")).toBe("darwin-arm64");
    expect(cuaDriverTargetKey("darwin", "x64")).toBe("darwin-x64");
    expect(cuaDriverTargetKey("linux", "x64")).toBe("linux-x64");
    expect(cuaDriverTargetKey("linux", "arm64")).toBe("linux-arm64");
    expect(cuaDriverTargetKey("win32", "x64")).toBe("win32-x64");
    expect(cuaDriverTargetKey("freebsd", "x64")).toBeNull();
    expect(cuaDriverTargetKey("darwin", "ia32")).toBeNull();
  });

  it("refuses a machine the pin has no build for instead of downloading something wrong", async () => {
    const manager = createDeferredArtifactManager({ userDataPath: userData });
    await expect(
      ensureCuaDriver({
        manager,
        lockPath: join(process.cwd(), "native-runtime.lock.json"),
        platform: "freebsd",
        architecture: "x64",
      }),
    ).rejects.toThrow(/not published for freebsd-x64/u);
  });

  it("installs through the profile's own root", async () => {
    const manager = createDeferredArtifactManager({
      userDataPath: userData,
      fetchImpl: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(payload));
              controller.close();
            },
          }),
          { status: 200 },
        ),
      // The real extractor shells out to tar; this test is about where the artifact lands, not the archive.
      extract: async ({ destination }) => {
        await rm(destination, { recursive: true, force: true });
        const { mkdir, writeFile } = await import("node:fs/promises");
        await mkdir(destination, { recursive: true });
        await writeFile(join(destination, "cua-driver"), "binary");
      },
    });

    const directory = await manager.ensure("cua-driver", {
      url: "https://example.test/cua-driver.tar.gz",
      sha256: digest,
      bytes: payload.byteLength,
      fileName: "cua-driver.tar.gz",
      archive: true,
    });

    expect(directory).toBe(deferredArtifactDirectory(userData, "cua-driver"));
    expect(await readFile(join(directory, "cua-driver"), "utf8")).toBe("binary");
  });
});
