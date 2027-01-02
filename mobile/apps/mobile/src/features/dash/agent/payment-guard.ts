import { PAYMENT_APP_NAMES, PAYMENT_APP_PHRASES, PAYMENT_PACKAGES, PAYMENT_SCREEN_PHRASES } from "./safety-lists";
import { joinedText, type ScreenInfo } from "./screen-info";
import { hasCardNumber } from "./secrets";
import { firstMatch, tokens } from "./words";

/**
 * Payments are a hard stop. The agent may navigate up to a payment screen, never through it.
 * Returns why this screen is a payment context, or null if it is not.
 */
export function paymentReason(screen: ScreenInfo): string | null {
  if (screen.pkg !== null && PAYMENT_PACKAGES.has(screen.pkg)) return "a payment app is open";
  const text = joinedText(screen);
  const phrase =
    firstMatch(text, PAYMENT_SCREEN_PHRASES) ?? (screen.textOnly ? firstMatch(text, PAYMENT_APP_PHRASES) : null);
  if (phrase !== null) return `the screen asks for "${phrase}"`;
  return hasCardNumber(text) ? "a card number is on screen" : null;
}

const BANK_WORDS = new Set(["bank", "banking", "wallet", "upi"]);

/** On iOS, whether an app is for payments or a bank, as far as its identifier and its name tell. */
export const isPaymentApp = (bundle: string, name: string): boolean =>
  PAYMENT_PACKAGES.has(bundle) || opensPayments(name) || tokens(name).some((word) => BANK_WORDS.has(word));

/** On iOS, whether a tap on `label` opens a payment app. */
export const opensPayments = (label: string): boolean => PAYMENT_APP_NAMES.has(tokens(label).join(" "));
