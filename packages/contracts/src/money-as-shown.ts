/**
 * Money read off a page, kept as the page showed it.
 *
 * A computer-use flow reads prices in whatever currency the page chose for its locale: the same
 * search on the same site can answer in dollars on one run and rupees on the next. Recording the
 * digits and calling them dollars because dollars came first is a fabricated fact, so the reading
 * keeps the text verbatim and only names a currency when the page itself named one.
 */

/** A currency symbol that stands for exactly one currency. "$" and "¥" are not in here, on purpose. */
const UNAMBIGUOUS_SYMBOLS: Readonly<Record<string, string>> = {
  "€": "EUR",
  "£": "GBP",
  "₹": "INR",
  "₺": "TRY",
  "₩": "KRW",
  "₪": "ILS",
  "₦": "NGN",
  "₱": "PHP",
  "₴": "UAH",
  "R$": "BRL",
  "CHF": "CHF",
  "zł": "PLN",
};

export interface MoneyAsShown {
  /** Exactly the characters the page showed, before any change. */
  text: string;
  /** The digits as shown, thousands separators and decimal mark included. */
  amount: string;
  /** The ISO code when the page showed one, or a symbol only one currency uses. Null when it did not. */
  currency: string | null;
  /** The symbol or code as it appeared, so a caller can show the reader what it saw. */
  symbol: string;
}

const CODE = /\b([A-Z]{3})\b/u;
const SYMBOL = /(R\$|zł|CHF|[€£₹₺₩₪₦₱₴$¥])/u;
const AMOUNT = /(\d[\d\s.,'’]*\d|\d)/u;

/**
 * Reads money the way it is printed. Never converts, never relabels, and never picks a currency the
 * page did not show: a bare number comes back with currency null so the caller has to ask or say so.
 */
export function readMoneyAsShown(text: string): MoneyAsShown | null {
  const amount = AMOUNT.exec(text)?.[1]?.trim();
  if (!amount) return null;
  const code = CODE.exec(text)?.[1] ?? null;
  const symbol = SYMBOL.exec(text)?.[1] ?? null;
  const currency = code ?? (symbol ? (UNAMBIGUOUS_SYMBOLS[symbol] ?? null) : null);
  return { text, amount, currency, symbol: code ?? symbol ?? "" };
}
