import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DeferredArtifactFailure,
  DeferredArtifactManager,
  type DeferredArtifactSource,
  type DeferredArtifactState,
} from "./deferred-artifact-manager";
import { DEFERRED_ARTIFACTS_ENV, deferredArtifactsEnabled } from "./deferred-artifacts-flag";

const payload = Buffer.from("cua-driver-binary-payload");
const digest = createHash("sha256").update(payload).digest("hex");

function streamedResponse(bytes: Buffer, init: ResponseInit = {}): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(bytes));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, ...init });
}

function source(overrides: Partial<DeferredArtifactSource> = {}): DeferredArtifactSource {
  return {
    url: "https://example.test/cua-driver.tar.gz",
    sha256: digest,
    bytes: payload.byteLength,
    fileName: "cua-driver.tar.gz",
    archive: false,
    ...overrides,
  };
}

describe("deferred artifacts flag", () => {
  it("is off unless it is explicitly turned on", () => {
    expect(deferredArtifactsEnabled({})).toBe(false);
    expect(deferredArtifactsEnabled({ [DEFERRED_ARTIFACTS_ENV]: "0" })).toBe(false);
    expect(deferredArtifactsEnabled({ [DEFERRED_ARTIFACTS_ENV]: "off" })).toBe(false);
    expect(deferredArtifactsEnabled({ [DEFERRED_ARTIFACTS_ENV]: "1" })).toBe(true);
    expect(deferredArtifactsEnabled({ [DEFERRED_ARTIFACTS_ENV]: " TRUE " })).toBe(true);
  });
});

describe("DeferredArtifactManager", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "deferred-artifacts-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("downloads, verifies, installs, and reports each phase", async () => {
    const phases: DeferredArtifactState["phase"][] = [];
    let fetches = 0;
    const manager = new DeferredArtifactManager({
      root,
      fetchImpl: async () => {
        fetches += 1;
        return streamedResponse(payload);
      },
      onState: (state) => phases.push(state.phase),
    });

    const directory = await manager.ensure("cua-driver", source());

    expect(phases.filter((phase, index) => phase !== phases[index - 1])).toEqual([
      "downloading",
      "verifying",
      "installing",
      "ready",
    ]);
    expect(fetches).toBe(1);
    expect(await readFile(join(directory, ".complete.json"), "utf8")).toContain(digest);
    expect(await manager.present("cua-driver")).toBe(true);
  });

  it("does not download twice", async () => {
    let fetches = 0;
    const manager = new DeferredArtifactManager({
      root,
      fetchImpl: async () => {
        fetches += 1;
        return streamedResponse(payload);
      },
    });

    await manager.ensure("cua-driver", source());
    await manager.ensure("cua-driver", source());

    expect(fetches).toBe(1);
  });

  it("shares one download between concurrent callers", async () => {
    let fetches = 0;
    let openGate = () => {};
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    const manager = new DeferredArtifactManager({
      root,
      fetchImpl: async () => {
        fetches += 1;
        await gate;
        return streamedResponse(payload);
      },
    });

    const first = manager.ensure("cua-driver", source());
    const second = manager.ensure("cua-driver", source());
    await vi.waitFor(() => expect(fetches).toBe(1));
    openGate();

    const [firstDirectory, secondDirectory] = await Promise.all([first, second]);
    expect(fetches).toBe(1);
    expect(firstDirectory).toBe(secondDirectory);
  });

  it("refuses a download that does not match the release checksum and installs nothing", async () => {
    const manager = new DeferredArtifactManager({
      root,
      fetchImpl: async () => streamedResponse(payload),
    });

    await expect(manager.ensure("cua-driver", source({ sha256: "0".repeat(64) }))).rejects.toBeInstanceOf(
      DeferredArtifactFailure,
    );
    expect(manager.state("cua-driver").phase).toBe("failed");
    expect(manager.state("cua-driver").error).toContain("did not arrive intact");
    expect(await manager.present("cua-driver")).toBe(false);
  });

  it("names the server's answer when the download is refused", async () => {
    const manager = new DeferredArtifactManager({
      root,
      fetchImpl: async () => new Response("nope", { status: 503, statusText: "Service Unavailable" }),
    });

    await expect(manager.ensure("voice", source())).rejects.toThrow(/answered 503 Service Unavailable/u);
    expect(manager.state("voice").error).toContain("Voice could not be downloaded");
  });

  it("says so when an archive arrives and no extractor is configured", async () => {
    const manager = new DeferredArtifactManager({
      root,
      fetchImpl: async () => streamedResponse(payload),
    });

    await expect(manager.ensure("remote-desktop-runtime", source({ archive: true }))).rejects.toThrow(
      /arrives as an archive/u,
    );
    expect(await manager.present("remote-desktop-runtime")).toBe(false);
  });

  it("extracts an archive through the configured extractor", async () => {
    const manager = new DeferredArtifactManager({
      root,
      fetchImpl: async () => streamedResponse(payload),
      extract: async ({ destination }) => {
        await rm(destination, { recursive: true, force: true });
        const { mkdir, writeFile } = await import("node:fs/promises");
        await mkdir(destination, { recursive: true });
        await writeFile(join(destination, "operator"), "binary");
      },
    });

    const directory = await manager.ensure("operator", source({ archive: true }));

    expect(await readFile(join(directory, "operator"), "utf8")).toBe("binary");
    expect(manager.state("operator").phase).toBe("ready");
  });
});
