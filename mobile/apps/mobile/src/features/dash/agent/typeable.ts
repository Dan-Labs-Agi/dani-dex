const PLAIN: Record<string, string> = {
  "‘": "'",
  "’": "'",
  "“": '"',
  "”": '"',
  "–": "-",
  "—": "-",
  "…": "...",
  "\u00a0": " ",
};

/**
 * `text` as the keys of an iPhone's keyboard control can type it: printable ASCII on one line, as a new
 * line could send a message. Null when it has other characters, which go through the clipboard.
 */
export function typeable(text: string): string | null {
  const plain = text.replace(/[‘’“”–—…\u00a0]/g, (mark) => PLAIN[mark] ?? mark);
  return /^[\x20-\x7e]*$/.test(plain) ? plain : null;
}
