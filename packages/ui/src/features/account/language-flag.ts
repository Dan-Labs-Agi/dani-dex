/**
 * The flag beside a language name, as a file the app ships.
 *
 * It used to be a pair of regional indicator code points, which is a flag only where the operating
 * system happens to have an emoji font with flag glyphs: Windows never has one, so it draws the two
 * letters, and a box with no emoji font draws two empty squares. A flag the app cannot draw is not a
 * flag, so every language gets a small SVG beside its name instead.
 */

/** Language to the region whose flag stands beside it, when nothing better is known. */
export const FLAG_REGION = {
  en: "US",
  ar: "SA",
  de: "DE",
  es: "ES",
  fr: "FR",
  he: "IL",
  it: "IT",
  ja: "JP",
  ko: "KR",
  nl: "NL",
  pl: "PL",
  pt: "BR",
  ru: "RU",
  tr: "TR",
  zh: "CN",
} as const;

export type FlagLanguage = keyof typeof FLAG_REGION;

/** Every region a flag file exists for. A region outside this set falls back to the language's own. */
const SHIPPED: ReadonlySet<string> = new Set([...Object.values(FLAG_REGION), "GB"]);

/** The region a language would show, taking the reader's own locale into account where a flag exists for it. */
export function flagRegion(id: FlagLanguage, systemLocale: string): string {
  const fallback = FLAG_REGION[id];
  try {
    const locale = new Intl.Locale(systemLocale);
    const region = locale.region?.toUpperCase();
    if (id !== "pt" && locale.language === id && region && SHIPPED.has(region)) return region;
  } catch {}
  return fallback;
}

/** The asset path for a language's flag. Always a file in the bundle, never a data URI and never a glyph. */
export function flagAsset(id: FlagLanguage, systemLocale: string): string {
  return `/flags/${flagRegion(id, systemLocale).toLowerCase()}.svg`;
}
