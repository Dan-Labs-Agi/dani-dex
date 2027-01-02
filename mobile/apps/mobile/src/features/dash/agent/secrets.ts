/**
 * Recognises secrets in free text: card numbers (with a Luhn check), PIN/OTP/password
 * disclosures, and known vault values. Used to keep secrets out of typed text and cloud calls.
 */
const CARD = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
// "pin is 4821", "OTP: 482193", "password = hunter2", "mera pin 4821 hai"
const DISCLOSURE =
  /\b(pin|upi pin|atm pin|mpin|otp|cvv|cvc|passcode|password|pass code|verification code)\b\s*(?:is|was|:|=|hai|h|number)?\s*["']?([A-Za-z0-9@#$%^&*!_.-]{3,})/i;
// On a screen "Password" is often just a title, so the value must have a digit or follow ":" or "=".
const SHOWN =
  /\b(pin|mpin|otp|cvv|cvc|passcode|password|pass code|verification code)\b(?:\s*[:=]\s*|\s*(?:is|was|hai|h|number)?\s*["']?(?=[A-Za-z@#$%^&*!_.-]*\d))["']?[A-Za-z0-9@#$%^&*!_.-]{3,}/i;

export function luhn(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export const hasCardNumber = (text: string): boolean =>
  [...text.matchAll(CARD)].some((match) => luhn(match[0].replace(/\D/g, "")));

/** True when screen text shows a secret, not just the word for one. */
export const shownOnScreen = (text: string): boolean => hasCardNumber(text) || SHOWN.test(text);

export const hasDisclosure = (text: string): boolean => DISCLOSURE.test(text);

/** True when `text` contains any secret, including any of `known` (e.g. vault values). */
export const containsSecret = (text: string, known: readonly string[] = []): boolean =>
  hasCardNumber(text) || hasDisclosure(text) || known.some((value) => value.length >= 3 && text.includes(value));
