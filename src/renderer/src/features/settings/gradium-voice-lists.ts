export type GradiumVoiceList = readonly (readonly [id: string, name: string, locale: string])[];

/** The locales present in a voice list, in first-seen order. */
export function gradiumLocales(voices: GradiumVoiceList): string[] {
  return [...new Set(voices.map(([, , locale]) => locale))];
}

/** The voices of one locale. */
export function gradiumVoicesFor(voices: GradiumVoiceList, locale: string): GradiumVoiceList {
  return voices.filter(([, , voiceLocale]) => voiceLocale === locale);
}
