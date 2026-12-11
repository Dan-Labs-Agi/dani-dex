/**
 * Turns a request like "give me the recruiter" or "I need someone to chase invoices" into a persona, or says
 * plainly that there is none. Matching is deterministic: exact id and role beats an alias phrase, which beats
 * shared words. Nothing here invents a persona that the registry does not contain.
 */

export interface PersonaMatchInput {
  id: string;
  role: string;
  aliases: readonly string[];
}

export type PersonaResolution<T extends PersonaMatchInput> =
  | { kind: "matched"; persona: T; matchedOn: string; score: number }
  | { kind: "ambiguous"; candidates: T[] }
  | { kind: "none" };

/** Below this a match is a coincidence rather than a request for the role. */
export const PERSONA_MATCH_THRESHOLD = 0.6;
/** Two personas this close to each other mean the request names neither. */
export const PERSONA_AMBIGUITY_MARGIN = 0.04;

const LEAD_FILLERS = [
  /^(?:please\s+)?(?:can|could|would)\s+you\s+/u,
  /^i\s+(?:need|want|would\s+like|am\s+looking\s+for)\s+/u,
  /^(?:give|get|bring|pull|start|spin\s+up|set\s+up|hire|fetch|open)\s+me\s+/u,
  /^(?:give|get|bring|pull|start|spin\s+up|set\s+up|hire|fetch|open)\s+/u,
  /^let'?s\s+(?:get|start|use|run)\s+/u,
  /^(?:who|what)\s+(?:can|could|should)\s+/u,
  /^find\s+me\s+/u,
  /^dani,?\s+/u,
];

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "some",
  "someone",
  "somebody",
  "something",
  "agent",
  "persona",
  "person",
  "role",
  "to",
  "for",
  "that",
  "who",
  "which",
  "can",
  "could",
  "please",
  "now",
  "me",
  "my",
  "i",
  "we",
  "you",
  "and",
  "or",
  "of",
  "on",
  "in",
  "with",
  "need",
  "want",
  "like",
  "help",
  "dani",
  "please",
]);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ");
}

function stripLeadFillers(text: string): string {
  let current = text;
  for (const pattern of LEAD_FILLERS) {
    const next = current.replace(pattern, "").trim();
    if (next !== current) current = next;
  }
  return current;
}

function stem(token: string): string {
  return token.length > 3 && token.endsWith("s") ? token.slice(0, -1) : token;
}

function contentTokens(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((token) => token.length > 1 && !STOPWORDS.has(token))
    .map(stem);
}

function containsPhrase(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  return ` ${haystack} `.includes(` ${phrase} `);
}

interface Scored<T> {
  persona: T;
  score: number;
  matchedOn: string;
}

function scorePersona<T extends PersonaMatchInput>(
  request: string,
  core: string,
  tokens: ReadonlySet<string>,
  persona: T,
): Scored<T> {
  const id = normalize(persona.id);
  const role = normalize(persona.role);
  if (core === id) return { persona, score: 1, matchedOn: `id:${persona.id}` };
  if (core === role) return { persona, score: 0.98, matchedOn: `role:${persona.role}` };
  if (containsPhrase(request, role)) return { persona, score: 0.92, matchedOn: `role:${persona.role}` };

  let best: Scored<T> = { persona, score: 0, matchedOn: "" };
  for (const alias of persona.aliases) {
    const phrase = normalize(alias);
    if (!phrase) continue;
    if (containsPhrase(request, phrase)) {
      const score = 0.9;
      if (score > best.score) best = { persona, score, matchedOn: `alias:${alias}` };
    }
  }
  if (best.score > 0) return best;

  const vocabulary = new Set<string>([
    ...contentTokens(persona.id),
    ...contentTokens(persona.role),
    ...persona.aliases.flatMap((alias) => contentTokens(alias)),
  ]);
  if (vocabulary.size === 0 || tokens.size === 0) return best;
  let shared = 0;
  for (const token of tokens) if (vocabulary.has(token)) shared += 1;
  const overlap = shared / tokens.size;
  const coverage = shared / vocabulary.size;
  // Shared words only count when at least two of them carry the request, so "find me a job" stays unmatched.
  const score = shared >= 2 && overlap >= 0.6 ? Math.min(0.85, 0.45 + overlap * 0.3 + coverage * 0.1) : 0;
  return score > 0 ? { persona, score, matchedOn: `words:${shared}` } : best;
}

export function resolvePersona<T extends PersonaMatchInput>(
  request: string,
  personas: readonly T[],
): PersonaResolution<T> {
  const normalized = stripLeadFillers(normalize(request));
  const core = normalized
    .split(" ")
    .filter((token) => !STOPWORDS.has(token))
    .join(" ");
  const tokens = new Set(contentTokens(request));
  if (!normalized) return { kind: "none" };

  const scored = personas
    .map((persona) => scorePersona(normalized, core, tokens, persona))
    .filter((entry) => entry.score >= PERSONA_MATCH_THRESHOLD)
    .sort((left, right) => right.score - left.score);

  const [top, second] = scored;
  if (!top) return { kind: "none" };
  if (second && top.score - second.score <= PERSONA_AMBIGUITY_MARGIN)
    return { kind: "ambiguous", candidates: [top.persona, second.persona] };
  return { kind: "matched", persona: top.persona, matchedOn: top.matchedOn, score: top.score };
}
