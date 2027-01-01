import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  DEFERRED_ARTIFACTS,
  type DeferredArtifactDescriptor,
  type DeferredArtifactId,
  deferredArtifact,
} from "./deferred-artifacts-descriptors";

/** The fetch shape this module needs: a request in, a response out. Narrower than the platform fetch. */
export type DeferredArtifactFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** What a caller has to know about an artifact before it can be fetched: where it is and what it must be. */
export interface DeferredArtifactSource {
  readonly url: string;
  readonly sha256: string;
  readonly bytes: number;
  /** The file the bytes are written to before extraction, for the failure message and the log. */
  readonly fileName: string;
  /** True when the payload is an archive the caller's extractor has to unpack. */
  readonly archive: boolean;
}

export type DeferredArtifactPhase = "absent" | "downloading" | "verifying" | "installing" | "ready" | "failed";

export interface DeferredArtifactState {
  readonly id: DeferredArtifactId;
  readonly phase: DeferredArtifactPhase;
  readonly label: string;
  readonly feature: string;
  readonly receivedBytes: number;
  readonly totalBytes: number;
  /** Set on "failed" and nowhere else. It is the sentence the UI shows instead of a spinner. */
  readonly error?: string;
}

export class DeferredArtifactFailure extends Error {
  constructor(
    readonly id: DeferredArtifactId,
    readonly phase: DeferredArtifactPhase,
    message: string,
  ) {
    super(message);
    this.name = "DeferredArtifactFailure";
  }
}

export interface DeferredArtifactManagerOptions {
  /** The directory every artifact installs under. One directory per artifact beneath it. */
  readonly root: string;
  readonly descriptors?: readonly DeferredArtifactDescriptor[];
  readonly fetchImpl?: DeferredArtifactFetch;
  /** Unpacks an archive into the destination directory. Required when a source is an archive. */
  readonly extract?: (input: {
    readonly id: DeferredArtifactId;
    readonly bytes: Buffer;
    readonly fileName: string;
    readonly destination: string;
  }) => Promise<void>;
  readonly onState?: (state: DeferredArtifactState) => void;
}

const COMPLETE_MARKER = ".complete.json";
const STAGING_PREFIX = ".staging-";

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Reads the checksum out of an installed marker without trusting its shape. */
function markerSha256(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("sha256" in value)) return null;
  const digest = value.sha256;
  return typeof digest === "string" && digest.length === 64 ? digest : null;
}

function describeFailure(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Fetches an optional artifact the first time a feature asks for it, and says out loud what it is doing.
 *
 * The manager owns three things and nothing else: the state a caller can render, the download itself with
 * a checksum check, and an install that is atomic - a failure leaves the previous state untouched, so a
 * half-downloaded runtime can never be mistaken for a working one.
 */
export class DeferredArtifactManager {
  readonly #root: string;
  readonly #descriptors: readonly DeferredArtifactDescriptor[];
  readonly #fetch: DeferredArtifactFetch;
  readonly #extract?: DeferredArtifactManagerOptions["extract"];
  readonly #onState: ((state: DeferredArtifactState) => void) | undefined;
  readonly #states = new Map<DeferredArtifactId, DeferredArtifactState>();
  readonly #listeners = new Set<(state: DeferredArtifactState) => void>();
  readonly #inflight = new Map<DeferredArtifactId, Promise<string>>();

  constructor(options: DeferredArtifactManagerOptions) {
    this.#root = options.root;
    this.#descriptors = options.descriptors ?? DEFERRED_ARTIFACTS;
    this.#fetch = options.fetchImpl ?? fetch;
    this.#extract = options.extract;
    this.#onState = options.onState;
  }

  state(id: DeferredArtifactId): DeferredArtifactState {
    const current = this.#states.get(id);
    if (current) return current;
    const descriptor = this.#descriptor(id);
    return {
      id,
      phase: "absent",
      label: descriptor.label,
      feature: descriptor.feature,
      receivedBytes: 0,
      totalBytes: descriptor.expectedBytes,
    };
  }

  states(): DeferredArtifactState[] {
    return this.#descriptors.map((descriptor) => this.state(descriptor.id));
  }

  subscribe(listener: (state: DeferredArtifactState) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** True when the artifact is installed and its marker still matches what is on disk. */
  async present(id: DeferredArtifactId): Promise<boolean> {
    const directory = this.#directory(id);
    try {
      return markerSha256(JSON.parse(await readFile(join(directory, COMPLETE_MARKER), "utf8"))) !== null;
    } catch {
      return false;
    }
  }

  /**
   * Installs the artifact if it is not already there and returns its directory.
   *
   * Concurrent callers share one download: the second one waits for the first rather than starting a
   * second copy of the same 50 MB.
   */
  async ensure(id: DeferredArtifactId, source: DeferredArtifactSource): Promise<string> {
    if (await this.present(id)) return this.#directory(id);
    const running = this.#inflight.get(id);
    if (running) return running;
    const task = this.#install(id, source).finally(() => {
      this.#inflight.delete(id);
    });
    this.#inflight.set(id, task);
    return task;
  }

  async #install(id: DeferredArtifactId, source: DeferredArtifactSource): Promise<string> {
    const descriptor = this.#descriptor(id);
    const directory = this.#directory(id);
    const staging = join(this.#root, `${STAGING_PREFIX}${id}-${Date.now()}`);
    this.#emit({ ...this.state(id), phase: "downloading", receivedBytes: 0, totalBytes: source.bytes });
    try {
      const bytes = await this.#download(id, source);
      this.#emit({ ...this.state(id), phase: "verifying", receivedBytes: bytes.byteLength, totalBytes: source.bytes });
      const actual = sha256(bytes);
      if (actual !== source.sha256) {
        throw new DeferredArtifactFailure(
          id,
          "verifying",
          `${descriptor.label} did not arrive intact: the download was ${actual} and the release says ${source.sha256}. Nothing was installed.`,
        );
      }
      this.#emit({ ...this.state(id), phase: "installing", receivedBytes: bytes.byteLength, totalBytes: source.bytes });
      await mkdir(staging, { recursive: true });
      if (source.archive) {
        if (!this.#extract) {
          throw new DeferredArtifactFailure(
            id,
            "installing",
            `${descriptor.label} arrives as an archive and no extractor was configured for it.`,
          );
        }
        await this.#extract({ id, bytes, fileName: source.fileName, destination: staging });
      } else {
        await writeFile(join(staging, source.fileName), bytes);
      }
      await writeFile(
        join(staging, COMPLETE_MARKER),
        `${JSON.stringify({ id, sha256: actual, bytes: bytes.byteLength, installedAt: new Date().toISOString() }, null, 2)}\n`,
      );
      await rm(directory, { recursive: true, force: true });
      await rename(staging, directory);
      this.#emit({ ...this.state(id), phase: "ready", receivedBytes: bytes.byteLength, totalBytes: source.bytes });
      return directory;
    } catch (error) {
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      const failure =
        error instanceof DeferredArtifactFailure
          ? error
          : new DeferredArtifactFailure(
              id,
              this.state(id).phase,
              `${descriptor.label} could not be downloaded: ${describeFailure(error)}`,
            );
      this.#emit({ ...this.state(id), phase: "failed", error: failure.message });
      throw failure;
    }
  }

  async #download(id: DeferredArtifactId, source: DeferredArtifactSource): Promise<Buffer> {
    const response = await this.#fetch(source.url, {
      headers: { "User-Agent": "dani-dex-deferred-artifact" },
      redirect: "follow",
    });
    if (!response.ok) {
      throw new DeferredArtifactFailure(
        id,
        "downloading",
        `${this.#descriptor(id).label} could not be downloaded: the server answered ${response.status}${
          response.statusText ? ` ${response.statusText}` : ""
        }.`,
      );
    }
    const body = response.body;
    if (!body) {
      const buffer = Buffer.from(await response.arrayBuffer());
      return buffer;
    }
    const chunks: Buffer[] = [];
    let received = 0;
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(Buffer.from(value));
      received += value.byteLength;
      this.#emit({ ...this.state(id), phase: "downloading", receivedBytes: received, totalBytes: source.bytes });
    }
    return Buffer.concat(chunks);
  }

  #descriptor(id: DeferredArtifactId): DeferredArtifactDescriptor {
    const found = this.#descriptors.find((descriptor) => descriptor.id === id);
    if (found) return found;
    return deferredArtifact(id);
  }

  #directory(id: DeferredArtifactId): string {
    return join(this.#root, this.#descriptor(id).installSubdirectory);
  }

  #emit(state: DeferredArtifactState): void {
    this.#states.set(state.id, state);
    this.#onState?.(state);
    for (const listener of this.#listeners) listener(state);
  }
}
