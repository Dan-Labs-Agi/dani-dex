import { matchingSourceKeys } from "@dani-dex/i18n";
import { normalizeMessage } from "@dani-dex/user-errors/reference";

export function webhookFailureCode(error: unknown, fallback: string): string {
  return matchingSourceKeys(normalizeMessage(error))[0] === "error.backend.webhookRouteLimit"
    ? "webhook_route_limit"
    : fallback;
}
