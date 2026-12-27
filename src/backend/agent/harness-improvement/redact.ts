const SECRET_PATTERNS: readonly [RegExp, string][] = [
  [/sk-[A-Za-z0-9_-]{16,}/g, "sk-REDACTED"],
  [/gh[pousr]_[A-Za-z0-9]{20,}/g, "gh-REDACTED"],
  [/xox[abprs]-[A-Za-z0-9-]{10,}/g, "xox-REDACTED"],
  [/(?<=(?:password|passwd|token|secret|api[_-]?key|authorization)\s*[=:]\s*)("[^"]{3,}"|'[^']{3,}'|[^\s,;]{6,})/gi, "REDACTED"],
  [/(?<=\bBearer\s)[A-Za-z0-9._-]{12,}/g, "REDACTED"],
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, "jwt-REDACTED"],
];

/** Masks credential-shaped text before a run is written to disk. */
export function redact(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SECRET_PATTERNS) out = out.replace(pattern, replacement);
  return out;
}

/** Trims a stored string, keeping the head and the tail so both ends stay readable. */
export function trimText(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const head = Math.floor(limit * 0.7);
  const tail = limit - head;
  return `${text.slice(0, head)}\n…[${text.length - limit} characters trimmed]…\n${text.slice(-tail)}`;
}
