/**
 * The operations a host manager drives. The manager itself lives in scripts/host-manager-macos.ts, which is
 * the only thing that runs it: nothing in the app imports it, and the copy that used to sit here was never
 * constructed. This file keeps the shape both sides agree on.
 */
export interface HostManagerOperations {
  stageLatest: () => Promise<string | null>;
  install: (version: string) => Promise<void>;
  installedVersion: () => Promise<string>;
  runningTenants: () => Promise<Array<{ uid: number; pid: number }>>;
  applicationInUse: () => Promise<boolean>;
}
