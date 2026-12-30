/** Whole-word, case-insensitive phrase matching shared by the safety checks. */
export const tokens = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

/** True when `phrase` appears in `text` as consecutive whole words. */
export function containsWords(text: string, phrase: string): boolean {
  const words = tokens(text);
  const target = tokens(phrase);
  if (!target.length || words.length < target.length) return false;
  for (let i = 0; i <= words.length - target.length; i += 1) {
    if (target.every((word, j) => words[i + j] === word)) return true;
  }
  return false;
}

export const firstMatch = (text: string, phrases: Iterable<string>): string | null => {
  for (const phrase of phrases) if (containsWords(text, phrase)) return phrase;
  return null;
};
