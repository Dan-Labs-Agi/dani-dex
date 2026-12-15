/**
 * The harness ships from upstream, so a fix we need cannot ride in the checkout we clone. This module
 * carries a patch file pinned to one upstream commit: the installer applies it right after the
 * repository stage and before anything builds, so no venv or workspace copy is ever made from
 * unpatched code.
 *
 * The second half matters as much as the first. The per-install workspace copy lives under
 * `environments/<generation>/workspace`, and a generation's identity is derived from the pinned
 * requirements, not from the source tree, so a patched checkout with unchanged pins reuses the
 * generation it already had and the running code stays unpatched. Whenever the shipped patch digest
 * differs from the one recorded for the install, the existing generations are discarded so the next
 * build recreates them from the patched tree.
 */
import { createHash } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const HERMES_HARNESS_PATCH = {
  base: "b200f5bc60e31588ba2cb60e288029c4a54ba5fa",
  file: "0001-turn-continuation.patch",
  sha256: "77579e84cac67d8cceddf55014bacfc67dd1927e07b42e03806525b1dcf6f157",
} as const;

export const HARNESS_PATCH_DIRECTORY = "hermes-patches/b200f5bc60";
const RECORD = "hermes-harness-patch.json";

export class HarnessPatchError extends Error {
  readonly reason: "base" | "digest" | "apply" | "missing";
  constructor(reason: HarnessPatchError["reason"], message: string) {
    super(message);
    this.name = "HarnessPatchError";
    this.reason = reason;
  }
}

export type PatchRecord = { base: string; sha256: string; appliedAt: string };

export function digestOf(body: string | Uint8Array): string {
  return createHash("sha256").update(body).digest("hex");
}

/** Whether an install built from this record needs its generations thrown away and rebuilt. */
export function needsRebuild(recorded: PatchRecord | null, shipped: { base: string; sha256: string }): boolean {
  if (!recorded) return true;
  return recorded.base !== shipped.base || recorded.sha256 !== shipped.sha256;
}

export function assertBaseCommit(actual: string | null, expected: string): void {
  const found = (actual ?? "").trim();
  if (found !== expected) {
    throw new HarnessPatchError(
      "base",
      `The harness checkout is at ${found || "an unknown commit"}, but the shipped patch is built for ${expected}. Update the patch for this commit before installing.`,
    );
  }
}

export function assertPatchDigest(actual: string, expected: string): void {
  if (actual !== expected) {
    throw new HarnessPatchError(
      "digest",
      `The harness patch does not match its recorded sha256 (expected ${expected}, found ${actual}). Refusing to install a patch nobody reviewed.`,
    );
  }
}

export type HarnessPatchSpec = { base: string; file: string; sha256: string };

export type HarnessPatchOptions = {
  /** The cloned upstream checkout. */
  checkout: string;
  /** The per-install directory that holds `environments/`. */
  installRoot: string;
  /** Directory holding the shipped patch, e.g. `<resources>/hermes-patches/b200f5bc60`. */
  patchDirectory: string;
  run: (argv: string[], options: { cwd: string }) => Promise<{ code: number; output: string }>;
  /** Test seam: the shipped patch is the default. */
  patch?: HarnessPatchSpec;
  now?: () => Date;
};

export type HarnessPatchResult = {
  applied: boolean;
  rebuiltGenerations: boolean;
  record: PatchRecord;
};

/**
 * Apply the shipped harness patch to a fresh checkout and make sure nothing stale survives it.
 * Every failure throws `HarnessPatchError`, so an install stops with a readable reason instead of
 * quietly producing a build with the old behaviour.
 */
export async function applyHarnessPatch(options: HarnessPatchOptions): Promise<HarnessPatchResult> {
  const recordPath = join(options.installRoot, RECORD);
  const recorded = await readRecord(recordPath);
  const spec: HarnessPatchSpec = options.patch ?? HERMES_HARNESS_PATCH;
  const shipped = { base: spec.base, sha256: spec.sha256 };
  const rebuild = needsRebuild(recorded, shipped);

  let body: Buffer;
  try {
    body = await readFile(join(options.patchDirectory, spec.file));
  } catch {
    throw new HarnessPatchError("missing", `The harness patch is missing from ${options.patchDirectory}.`);
  }
  assertPatchDigest(digestOf(body), spec.sha256);

  const head = await options.run(["git", "rev-parse", "HEAD"], { cwd: options.checkout });
  if (head.code !== 0) {
    throw new HarnessPatchError("base", `Could not read the harness checkout commit: ${head.output.trim()}`);
  }
  assertBaseCommit(head.output, spec.base);

  const patchPath = join(options.patchDirectory, spec.file);
  const check = await options.run(["git", "apply", "--check", patchPath], { cwd: options.checkout });
  const alreadyApplied = check.code !== 0 && /patch does not apply|already exists/i.test(check.output);
  if (check.code !== 0 && !alreadyApplied) {
    throw new HarnessPatchError("apply", `The harness patch does not apply to this checkout: ${check.output.trim()}`);
  }
  if (!alreadyApplied) {
    const applied = await options.run(["git", "apply", patchPath], { cwd: options.checkout });
    if (applied.code !== 0) {
      throw new HarnessPatchError("apply", `The harness patch failed to apply: ${applied.output.trim()}`);
    }
  }

  if (rebuild) {
    // A generation's identity ignores source content, so the old copy would keep running the
    // unpatched code. Discard it; the next build recreates it from the patched tree.
    await rm(join(options.installRoot, "environments"), { recursive: true, force: true });
  }

  const record: PatchRecord = {
    base: spec.base,
    sha256: spec.sha256,
    appliedAt: (options.now?.() ?? new Date()).toISOString(),
  };
  await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return { applied: !alreadyApplied, rebuiltGenerations: rebuild, record };
}

export async function readRecord(path: string): Promise<PatchRecord | null> {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (!parsed || typeof parsed.base !== "string" || typeof parsed.sha256 !== "string") return null;
    return { base: parsed.base, sha256: parsed.sha256, appliedAt: String(parsed.appliedAt ?? "") };
  } catch {
    return null;
  }
}
