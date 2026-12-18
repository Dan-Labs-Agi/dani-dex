import { createOpenBotLogger } from "@openbot/logging";

const logger = createOpenBotLogger("provider-runtimes");

/**
 * A provider CLI that is present on the machine but cannot be used.
 *
 * Two shapes were measured on a clean machine: kilo 7.9.0 started, wrote output, and advertised zero ACP models; and a
 * system opencode was older than the database its own newer version had written. Neither is a failure of this app, and
 * the app carries on with another provider, so neither belongs in a red toast on a first launch.
 */
export function isUnusableProviderCli(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    /did not advertise any ACP models/u.test(message) || /because a newer .{1,40} version changed it/u.test(message)
  );
}

/** The same question for a failure that may wrap its cause, as a runtime update failure does. */
export function unusableRuntimeCause(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current !== null && current !== undefined && !seen.has(current)) {
    seen.add(current);
    if (isUnusableProviderCli(current)) return true;
    current = current instanceof Error && "cause" in current ? current.cause : null;
  }
  return false;
}

/** Records a runtime update that failed only because the CLI on this machine cannot be used, and says whether to stop. */
export function quietUnusableRuntime(runtime: string, version: string | null, error: unknown): boolean {
  if (!unusableRuntimeCause(error)) return false;
  logger.info("A provider runtime cannot be used on this machine; carrying on without it.", {
    runtime,
    version,
    message: error instanceof Error ? error.message : String(error),
  });
  return true;
}
