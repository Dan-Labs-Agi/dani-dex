/**
 * The optional artifacts that can arrive on first use instead of shipping in the package.
 *
 * The byte counts are the measured sizes of the same directories inside a 0.85.0 macOS arm64 build:
 * remote-desktop-runtime 94 MB, cua-driver 50 MB, voice 36 MB, operator 10 MB, and the 1Password SDK's
 * wasm blob 13.4 MB. They are shown to the user before a download starts, so they must stay honest.
 */
export type DeferredArtifactId = "remote-desktop-runtime" | "cua-driver" | "voice" | "operator" | "onepassword-sdk";

export interface DeferredArtifactDescriptor {
  readonly id: DeferredArtifactId;
  /** Shown in the first-use state, so it reads as a sentence: "Downloading computer use (50 MB)". */
  readonly label: string;
  /** The feature that asks for it, for the same message: "computer use", "voice", "remote desktop". */
  readonly feature: string;
  readonly expectedBytes: number;
  /** Where the artifact lands, relative to the deferred-artifact root. */
  readonly installSubdirectory: string;
}

export const DEFERRED_ARTIFACTS: readonly DeferredArtifactDescriptor[] = [
  {
    id: "remote-desktop-runtime",
    label: "Remote desktop",
    feature: "remote desktop",
    expectedBytes: 94 * 1024 * 1024,
    installSubdirectory: "remote-desktop-runtime",
  },
  {
    id: "cua-driver",
    label: "Computer use",
    feature: "computer use",
    expectedBytes: 50 * 1024 * 1024,
    installSubdirectory: "cua-driver",
  },
  {
    id: "voice",
    label: "Voice",
    feature: "voice",
    expectedBytes: 36 * 1024 * 1024,
    installSubdirectory: "voice",
  },
  {
    id: "operator",
    label: "Operator",
    feature: "the operator",
    expectedBytes: 10 * 1024 * 1024,
    installSubdirectory: "operator",
  },
  {
    id: "onepassword-sdk",
    label: "1Password",
    feature: "1Password",
    expectedBytes: 14 * 1024 * 1024,
    installSubdirectory: "onepassword-sdk",
  },
];

export function deferredArtifact(id: DeferredArtifactId): DeferredArtifactDescriptor {
  const found = DEFERRED_ARTIFACTS.find((artifact) => artifact.id === id);
  if (!found) throw new Error(`No deferred artifact is declared for ${id}.`);
  return found;
}
