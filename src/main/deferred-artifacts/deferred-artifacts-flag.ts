/**
 * The switch that decides whether the optional artifacts ship inside the app or arrive on first use.
 *
 * Off is the default and off is today: every artifact is in the package, nothing is downloaded, and
 * every call site behaves exactly as it did before this module existed. On, the four binaries and the
 * 1Password SDK are fetched the first time a feature asks for them, with visible progress.
 */
export const DEFERRED_ARTIFACTS_ENV = "DANI_DEX_DEFERRED_ARTIFACTS";

export function deferredArtifactsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env[DEFERRED_ARTIFACTS_ENV]?.trim().toLowerCase();
  return value === "1" || value === "true";
}
