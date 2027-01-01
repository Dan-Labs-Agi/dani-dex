/**
 * Whether this package was built lean, read from the package's own metadata.
 *
 * A user's app has no environment variables to set, so the flag that turns first-use downloads on has to
 * travel inside the package. The lean build config writes `daniDexLean: true` into the packaged
 * package.json through electron-builder's extraMetadata; every other build has no such field and this
 * answers false, which leaves it behaving exactly as it does today.
 */
export function readLeanBuildFlag(packageJsonText: string): boolean {
  try {
    const parsed = JSON.parse(packageJsonText);
    if (typeof parsed !== "object" || parsed === null || !("daniDexLean" in parsed)) return false;
    return parsed.daniDexLean === true;
  } catch {
    return false;
  }
}
