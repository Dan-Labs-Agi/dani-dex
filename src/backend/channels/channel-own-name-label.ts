const OWN_LABEL_WORDS = new Set([
  "answer",
  "check",
  "here",
  "item",
  "note",
  "reply",
  "report",
  "result",
  "summary",
  "update",
]);

const LINE_LABEL = /\n\s*(?:[-*]\s+)?(?:\*\*|__)?\p{Lu}[^\n:*_ ]{0,30}(?:\*\*|__)?:(?:\*\*|__)?\s+\S/u;

export function withoutOwnNameLabel(text: string, name: string, streaming = false): string {
  const own = name.trim().toLocaleLowerCase();
  const match = /^\s*(?:\*\*|__)?([^\n:*_]{1,80}?)\s*(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*/u.exec(text);
  if (!own || !match?.[1]) return text;
  const label = match[1].trim().toLocaleLowerCase();
  const word = label.startsWith(`${own} `) ? label.slice(own.length + 1).trim() : null;
  if (label !== own && !(word && OWN_LABEL_WORDS.has(word))) return text;
  const rest = text.slice(match[0].length);
  if (LINE_LABEL.test(rest)) return text;
  if (rest.trim()) return rest;
  return streaming ? "" : text;
}
