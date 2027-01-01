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

type HarnessPatchFile = { file: string; sha256: string };

export type HarnessPatchSpec = HarnessPatchFile & { base: string; earlier?: readonly HarnessPatchFile[] };

const HERMES_HARNESS_PATCH: HarnessPatchSpec = {
  base: "b200f5bc60e31588ba2cb60e288029c4a54ba5fa",
  file: "0001-turn-continuation.patch",
  sha256: "3dc7c45156548f4223ea078dcc15fcd77363cf0784c468a3976d1c2cf10f17ca",
  earlier: [
    "b8420fb301c1a9699a50e915fd05be33cc718019c8cbdd546419b4be5cb46a7c",
    "ad3111431f66f610ac245feead2c7b984c2f9cee7af1ecbc03db8f41228f9583",
    "96b96f71e998125a6329be5638a244698151bb44389370e4095e630d5316b766",
    "5a6dee49faf391d3a71f9d1a078ff2a9b5a0bb2b380dbc2fec2769e9562dc285",
    "77579e84cac67d8cceddf55014bacfc67dd1927e07b42e03806525b1dcf6f157",
  ].map((sha256) => ({ file: `earlier/${sha256.slice(0, 8)}.patch`, sha256 })),
};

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

export type HarnessPatchOptions = {
  /** The cloned upstream checkout. */
  checkout: string;
  /** The per-install directory that holds `environments/`. */
  installRoot: string;
  /** Directory holding the shipped patch, e.g. `<resources>/hermes-patches/b200f5bc60`. */
  patchDirectory: string;
  run: (argv: string[], options: { cwd: string }) => Promise<{ code: number; output: string }>;
  /** Test seam: the shipped patch is the default. */
  patch?: HarnessPatchSpec | undefined;
  now?: () => Date;
};

type HarnessCheckout = Pick<HarnessPatchOptions, "checkout" | "patchDirectory" | "run" | "patch">;

type CheckoutState = { applied: boolean; shipped: string; earlier: string | null };

function git(options: HarnessCheckout, ...args: string[]): Promise<{ code: number; output: string }> {
  // Only the apply needs this: on a checkout that converts line endings, applying a patch rewrites
  // every line of the file it touches. Reading a commit does not care, so it keeps the plain call.
  const config = args[0] === "apply" ? ["-c", "core.autocrlf=false"] : [];
  return options.run(["git", ...config, ...args], { cwd: options.checkout });
}

async function reviewedPatch(directory: string, patch: HarnessPatchFile): Promise<string> {
  const path = join(directory, patch.file);
  let body: Buffer;
  try {
    body = await readFile(path);
  } catch {
    throw new HarnessPatchError("missing", `The harness patch is missing from ${directory}.`);
  }
  assertPatchDigest(digestOf(body), patch.sha256);
  return path;
}

async function inspectCheckout(options: HarnessCheckout, spec: HarnessPatchSpec): Promise<CheckoutState> {
  const shipped = await reviewedPatch(options.patchDirectory, spec);
  const head = await git(options, "rev-parse", "HEAD");
  if (head.code !== 0) {
    throw new HarnessPatchError("base", `Could not read the harness checkout commit: ${head.output.trim()}`);
  }
  assertBaseCommit(head.output, spec.base);
  const holds = async (patch: string) => (await git(options, "apply", "--reverse", "--check", patch)).code === 0;
  if (await holds(shipped)) return { applied: true, shipped, earlier: null };
  const check = await git(options, "apply", "--check", shipped);
  if (check.code === 0) return { applied: false, shipped, earlier: null };
  for (const patch of spec.earlier ?? []) {
    const earlier = await reviewedPatch(options.patchDirectory, patch);
    if (await holds(earlier)) return { applied: false, shipped, earlier };
  }
  throw new HarnessPatchError("apply", `The harness patch does not apply to this checkout: ${check.output.trim()}`);
}

async function patchCheckout(options: HarnessCheckout, { shipped, earlier }: CheckoutState): Promise<void> {
  if (earlier) {
    const reversed = await git(options, "apply", "--reverse", earlier);
    if (reversed.code !== 0) {
      throw new HarnessPatchError("apply", `The earlier harness patch stayed in place: ${reversed.output.trim()}`);
    }
  }
  const applied = await git(options, "apply", shipped);
  if (applied.code === 0) return;
  if (earlier) await git(options, "apply", earlier);
  throw new HarnessPatchError("apply", `The harness patch failed to apply: ${applied.output.trim()}`);
}

type InstalledHarnessResult = { applied: boolean; reason: string | null };

export async function patchInstalledHarness(
  options: HarnessCheckout & { idle: () => Promise<boolean> },
): Promise<InstalledHarnessResult> {
  try {
    const state = await inspectCheckout(options, options.patch ?? HERMES_HARNESS_PATCH);
    if (state.applied) return { applied: false, reason: null };
    if (!(await options.idle())) {
      return { applied: false, reason: "Hermes still runs from this checkout. The next start of the app tries again." };
    }
    await patchCheckout(options, state);
    return { applied: true, reason: null };
  } catch (error) {
    return { applied: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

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

  const state = await inspectCheckout(options, spec);
  if (!state.applied) await patchCheckout(options, state);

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
  return { applied: !state.applied, rebuiltGenerations: rebuild, record };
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
