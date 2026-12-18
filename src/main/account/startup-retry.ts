/**
 * Whether the startup handshake should try again. A 429 is congestion: the service is telling us to wait, not that
 * the request was wrong, and a stranger on their first run should not be handed a Retry button because the account
 * service was busy for a second. Everything else in the 4xx range is final, and a blocked network is not retried.
 */
export function startupRetryWanted(input: { blocked: boolean; status: number | null }): boolean {
  if (input.blocked) return false;
  if (input.status === null) return true;
  return input.status === 429 || input.status >= 500;
}
