/** Where a runner says how the task goes. The glasses speak short feedback from it. */
export interface GlassesPhoneReport {
  started(): void;
  /** One action finished. `app` is the name of the app in front, or null. */
  step(app: string | null): void;
  /** A null reason means the task succeeded. */
  ended(reason: string | null): void;
  /** The user refused the task before it started. */
  cancelled(): void;
}

/** Does on the phone what the wearer of the glasses asked for. */
export interface GlassesPhoneRunner {
  run(text: string, report: GlassesPhoneReport): void;
  stop(): void;
}

let runner: GlassesPhoneRunner | null = null;

/** Phone control registers itself here. Without a runner the glasses offer no phone tasks. */
export function setGlassesPhoneRunner(next: GlassesPhoneRunner | null): void {
  runner = next;
}

export function glassesPhoneRunner(): GlassesPhoneRunner | null {
  return runner;
}
