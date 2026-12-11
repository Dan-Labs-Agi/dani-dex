/**
 * The one thing the renderer needs from a mailbox read: the profile lines to put in front of a new
 * agent, and why there are none when there are none.
 */
export interface GmailProfilePreview {
  /** `unavailable` means no mailbox access is connected, which is the normal state until a token exists. */
  status: "ready" | "empty" | "unavailable" | "failed";
  lines: string[];
  error?: string;
}

export function isGmailProfilePreview(value: unknown): value is GmailProfilePreview {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { status?: unknown; lines?: unknown; error?: unknown };
  return (
    (candidate.status === "ready" ||
      candidate.status === "empty" ||
      candidate.status === "unavailable" ||
      candidate.status === "failed") &&
    Array.isArray(candidate.lines) &&
    candidate.lines.every((line) => typeof line === "string") &&
    (candidate.error === undefined || typeof candidate.error === "string")
  );
}
