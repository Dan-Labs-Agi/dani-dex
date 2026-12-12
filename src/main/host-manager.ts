/**
 * The operations a host manager drives. The manager itself is scripts/host-manager-macos.ts, which is the only
 * thing that runs it: the class that used to sit here was never constructed by anything in the app.
 */
export interface HostManagerOperations {
  stageLatest: () => Promise<string | null>;
  install: (version: string) => Promise<void>;
  installedVersion: () => Promise<string>;
  runningTenants: () => Promise<Array<{ uid: number; pid: number }>>;
  applicationInUse: () => Promise<boolean>;
}
