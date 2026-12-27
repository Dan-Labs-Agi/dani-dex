export type UnappliedSteer = "requeue" | "queue" | "drop";

function hasMessage(value: object): value is { message: unknown } {
  return "message" in value;
}

/** The text of whatever a failed steer rejected with, so the rule below can read the provider's own reason. */
export function causeText(cause: unknown): string {
  if (typeof cause === "string") return cause;
  if (cause !== null && typeof cause === "object" && hasMessage(cause) && typeof cause.message === "string")
    return cause.message;
  return String(cause);
}

/**
 * A steer the provider refused is only safe to re-queue when the refusal says the turn changed under it: the provider
 * rejected the message, so nothing was applied. Any other failure may have reached the provider, and the message keeps
 * its place in the queue rather than being delivered twice.
 */
export function unappliedSteer(input: {
  readonly turnStillActive: boolean;
  readonly cause: string;
  readonly turnChangedText: string;
}): UnappliedSteer {
  if (input.turnStillActive) return "queue";
  return input.cause.includes(input.turnChangedText) ? "requeue" : "drop";
}
