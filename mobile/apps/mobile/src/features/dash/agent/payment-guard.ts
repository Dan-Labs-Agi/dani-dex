import { PAYMENT_PACKAGES, PAYMENT_SCREEN_PHRASES } from "./safety-lists";
import { joinedText, type ScreenInfo } from "./screen-info";
import { hasCardNumber } from "./secrets";
import { firstMatch } from "./words";

/**
 * Payments are a hard stop. The agent may navigate up to a payment screen, never through it.
 * Returns why this screen is a payment context, or null if it is not.
 */
export function paymentReason(screen: ScreenInfo): string | null {
  if (screen.pkg !== null && PAYMENT_PACKAGES.has(screen.pkg)) return "a payment app is open";
  const text = joinedText(screen);
  const phrase = firstMatch(text, PAYMENT_SCREEN_PHRASES);
  if (phrase !== null) return `the screen asks for "${phrase}"`;
  return hasCardNumber(text) ? "a card number is on screen" : null;
}
