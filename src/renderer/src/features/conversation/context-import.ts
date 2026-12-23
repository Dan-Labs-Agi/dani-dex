import { redactText } from "@dani-dex/logging";

export type ImportProvider = "Instinct" | "Grok Bot" | "ChatGPT" | "Claude";
export interface ImportEntry {
  id: number;
  text: string;
  keep: boolean;
  redacted: boolean;
}

/**
 * Import-specific redaction on top of the shared secret redaction: card numbers and
 * "password is ..." prose are not registered secrets, so they get their own patterns here.
 */
const CARD_NUMBER = /\b(?:\d[ -]?){13,19}\b/gu;
const SECRET_PROSE =
  /\b(?:password|passwd|passphrase|api[ _-]?key|access[ _-]?token|secret|recovery[ _-]?code)\s*(?:is|:|=)\s*[^\s|]+/giu;

export function redactImportText(value: string): string {
  return redactText(value.replace(CARD_NUMBER, "[redacted]").replace(SECRET_PROSE, "[redacted]"));
}

export function parseImport(raw: string, provider: ImportProvider): { entries: ImportEntry[]; rejected: string[] } {
  const entries: ImportEntry[] = [];
  const rejected: string[] = [];
  for (const line of redactImportText(raw).split(/\r?\n/u)) {
    const body = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/u, "").trim();
    if (body.length < 4 || body.startsWith("```") || /^[A-Za-z ]+:$/u.test(body)) continue;
    if (!/^.+\|\s*Source:\s*[^|\s][^|]*\|\s*Uncertainty:\s*\S.*$/iu.test(body)) {
      rejected.push(body);
      continue;
    }
    const text = `Imported from ${provider} (historical): ${body}`;
    if (entries.some((entry) => entry.text === text)) continue;
    entries.push({ id: entries.length, text, keep: !body.includes("[redacted"), redacted: body.includes("[redacted") });
  }
  return { entries, rejected };
}
