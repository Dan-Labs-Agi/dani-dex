// Picks the one skill that fits a prompt. Pure and local: no network, no model call.
// The index comes from skills that really exist (marketplace listing, installed, local, workspace);
// this file only scores them.

export interface RouterSkill {
  /** Stable id the app uses to install or read the skill. */
  id: string;
  slug: string;
  name: string;
  description: string;
  category?: string;
  tags?: readonly string[];
  /** Asked not to be picked by the model, so it is never routed. */
  manualOnly?: boolean;
  /** Folder or SKILL.md path on disk, so the harness can read it without its own skill index. */
  location?: string;
  /** Where it came from: "marketplace", "installed", "local", "workspace" or "catalog". */
  source: string;
}

export interface RouterOptions {
  /** Lowest score a winner needs. Below it nothing is routed. */
  threshold?: number;
  /** The winner must beat the runner-up by this fraction of its own score. */
  margin?: number;
  /** How many candidates to return. */
  limit?: number;
  /** Ids of skills this agent already has: they win close calls and need no install. */
  installed?: ReadonlySet<string>;
  /** Skills the user said never to route, by id. */
  blocked?: ReadonlySet<string>;
  /** Score added per recorded "wrong skill" is subtracted from the skill's score, by id. */
  penalties?: ReadonlyMap<string, number>;
}

export interface RouterCandidate {
  skill: RouterSkill;
  score: number;
  /** The query words that matched, in the skill's own form. */
  matched: string[];
}

export interface RouterDecision {
  chosen: RouterCandidate | null;
  candidates: RouterCandidate[];
  /** Why nothing was chosen, when nothing was. */
  declined?: "empty" | "no-match" | "low-score" | "close-call" | "blocked";
}

const DEFAULT_THRESHOLD = 4;
const DEFAULT_MARGIN = 0.15;
const DEFAULT_LIMIT = 5;
/** A skill is routed only when at least this many distinct prompt words match it. */
const MIN_MATCHED_WORDS = 2;
const NAME_WEIGHT = 3;
const TAG_WEIGHT = 2;
const K1 = 1.4;
const B = 0.6;
const INSTALLED_BOOST = 1.1;
/** A winner this many times over the threshold needs no margin. */
const STRONG = 3;
/** A query word that appears in more than this share of skills tells nothing. */
const COMMON_SHARE = 0.4;

const STOP = new Set(
  (
    "a an and are as at be but by can do for from how i if in into is it its me my of on or our so that the their " +
    "them then there these they this to up us use using want we what when where which who will with would you your " +
    "please help need make get give just some any all new one also about should could has have had been being not " +
    "than too very more most other such own same like skill skills agent task tasks request requests user users " +
    "used uses work works working when before after over each both between through during only " +
    "word words number numbers per line lines count text ok okay say hi"
  ).split(" "),
);

/**
 * The shapes people use to ask about the assistant itself: what it can do, which model answers, who it is.
 * None of them is a job for a skill, and a skill picked for one of them makes the answer about the skill:
 * "list your capabilities in one line" came back as an investor pitch coach. A closed list, because these
 * are the phrasings people actually use, not a subject to guess at.
 */
const SELF_REFERENCE = [
  /\bwhat (?:can|could|do) you (?:do|help(?: with)?|offer)\b/u,
  /\bwhat do you do\b/u,
  /\bwhat are you(?:\?|$)/u,
  /\bwho are you\b/u,
  /\byour (?:capabilit\w*|abilit\w*|features)\b/u,
  /\b(?:which|what) model\b/u,
  /\bwhat(?:'s| is) your name\b/u,
] as const;

/**
 * What is left of a self-reference prompt once the question about the assistant is taken out: words about the
 * shape of the answer, never about work. Stems, because `tokens` stems. A prompt that still names work after
 * the question is removed is a real request that mentions the assistant, so it keeps routing.
 */
const SELF_FILLER = new Set([
  "list",
  "one",
  "line",
  "short",
  "sentenc",
  "word",
  "singl",
  "brief",
  "bullet",
  "answer",
  "messag",
  "exact",
  "actual",
  "underlying",
  "current",
  "dani",
  "bot",
  "yourself",
  "self",
  "tell",
  "runn",
  "us",
  "right",
  "now",
  "currently",
  "today",
  "here",
  "exactly",
  "really",
]);

/**
 * True when the prompt only asks about the assistant itself. "What can you do on my investor call" is not
 * one: taking the question out leaves "on my investor call", which names work.
 */
function asksAboutItself(prompt: string): boolean {
  const text = prompt.toLowerCase();
  if (!SELF_REFERENCE.some((pattern) => pattern.test(text))) return false;
  let rest = text;
  for (const pattern of SELF_REFERENCE) rest = rest.replace(new RegExp(pattern.source, "gu"), " ");
  return tokens(rest).every((term) => SELF_FILLER.has(term));
}

const SKILL_CREATOR_SLUG = "openbot-skill-creator";
const SKILL_CREATOR_STEPS =
  " When the message names draft_workflow_skill or revise_skill, start with that tool. A skill is a new workspace folder with a SKILL.md file (frontmatter with name and description, then the steps). Write that file, then call create_skill (or revise_skill for a change) with the folder path. The skill exists only after that tool returns an ID, so do not report it as saved before that. A script is not a skill.";
const CREATES_SKILL =
  /\b(?:create|make|save|write|build|turn|draft)\b[^.?!\n]{0,80}\b(?:an?|new|reusable) skill(?=\s*(?:[.,:;!?]|$|(?:that|from|for|called|named|to|which|and|so|with)\b))/iu;

function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("es")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

export function tokens(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/u)) {
    if (raw.length < 2 || STOP.has(raw) || /^[0-9]+$/u.test(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

interface Doc {
  skill: RouterSkill;
  freq: Map<string, number>;
  length: number;
  forms: Map<string, string>;
}

export interface RouterIndex {
  docs: Doc[];
  df: Map<string, number>;
  averageLength: number;
}

export function buildRouterIndex(skills: readonly RouterSkill[]): RouterIndex {
  const seen = new Set<string>();
  const docs: Doc[] = [];
  for (const skill of skills) {
    if (seen.has(skill.id) || skill.manualOnly) continue;
    seen.add(skill.id);
    const freq = new Map<string, number>();
    const forms = new Map<string, string>();
    let length = 0;
    const add = (text: string, weight: number) => {
      for (const raw of text.toLowerCase().split(/[^a-z0-9]+/u)) {
        if (raw.length < 2 || STOP.has(raw)) continue;
        const term = stem(raw);
        freq.set(term, (freq.get(term) ?? 0) + weight);
        if (!forms.has(term)) forms.set(term, raw);
        length += weight;
      }
    };
    add(`${skill.slug.replaceAll("-", " ")} ${skill.name}`, NAME_WEIGHT);
    add((skill.tags ?? []).join(" "), TAG_WEIGHT);
    add(skill.category ?? "", 1);
    add(skill.description, 1);
    docs.push({ skill, freq, length, forms });
  }
  const df = new Map<string, number>();
  for (const doc of docs) for (const term of doc.freq.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  const averageLength = docs.length ? docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length : 1;
  return { docs, df, averageLength };
}

export function routeSkill(index: RouterIndex, prompt: string, options: RouterOptions = {}): RouterDecision {
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const margin = options.margin ?? DEFAULT_MARGIN;
  const limit = options.limit ?? DEFAULT_LIMIT;
  const query = [...new Set(tokens(prompt))];
  if (!query.length || !index.docs.length) return { chosen: null, candidates: [], declined: "empty" };
  // A question about the assistant is answered from what the assistant is, not from a skill. A skill's
  // description carries enough generic words to win one of these, and the answer then describes the skill.
  if (asksAboutItself(prompt)) return { chosen: null, candidates: [], declined: "no-match" };
  const creator = CREATES_SKILL.test(prompt) && index.docs.find((doc) => doc.skill.slug === SKILL_CREATOR_SLUG);
  if (creator && !options.blocked?.has(creator.skill.id)) {
    const chosen = { skill: creator.skill, score: threshold, matched: ["skill"] };
    return { chosen, candidates: [chosen] };
  }
  const total = index.docs.length;
  const scored: RouterCandidate[] = [];
  for (const doc of index.docs) {
    let score = 0;
    const matched: string[] = [];
    for (const term of query) {
      const freq = doc.freq.get(term);
      if (!freq) continue;
      const documents = index.df.get(term) ?? 0;
      if (total >= 20 && documents / total > COMMON_SHARE) continue;
      const idf = Math.log(1 + (total - documents + 0.5) / (documents + 0.5));
      const lengthPart = 1 - B + B * (doc.length / index.averageLength);
      score += idf * ((freq * (K1 + 1)) / (freq + K1 * lengthPart));
      matched.push(doc.forms.get(term) ?? term);
    }
    if (score <= 0) continue;
    // Every matched word counts, but a skill that matches most of the question beats one matching a single rare word.
    score *= 0.6 + 0.4 * (matched.length / query.length);
    if (options.installed?.has(doc.skill.id)) score *= INSTALLED_BOOST;
    score -= options.penalties?.get(doc.skill.id) ?? 0;
    if (score > 0) scored.push({ skill: doc.skill, score: Math.round(score * 100) / 100, matched });
  }
  scored.sort((a, b) => b.score - a.score || a.skill.slug.localeCompare(b.skill.slug));
  const candidates = scored.slice(0, limit);
  const top = candidates[0];
  if (!top) return { chosen: null, candidates, declined: "no-match" };
  if (options.blocked?.has(top.skill.id)) return { chosen: null, candidates, declined: "blocked" };
  if (top.score < threshold) return { chosen: null, candidates, declined: "low-score" };
  // One shared word is not intent: "Reply with just the word ok" must not pick a reply skill.
  if (top.matched.length < MIN_MATCHED_WORDS) return { chosen: null, candidates, declined: "low-score" };
  const next = candidates[1];
  // Two strong matches are both good fits, so the top one stands. The margin guards weak matches only.
  if (next && top.score < threshold * STRONG && top.score - next.score < top.score * margin)
    return { chosen: null, candidates, declined: "close-call" };
  return { chosen: top, candidates };
}

export function routedSkillLine(candidate: RouterCandidate): string {
  const { slug, location } = candidate.skill;
  const matched = candidate.matched.join(", ");
  const steps = slug === SKILL_CREATOR_SLUG ? SKILL_CREATOR_STEPS : "";
  if (!location) {
    return `Skill router: use the "${slug}" skill for this request (matched: ${matched}). Read its SKILL.md first. Do not change its files unless the user asks to change this skill.${steps} Then answer the user's request directly without acknowledging this note.`;
  }
  const file = /SKILL\.md$/i.test(location) ? location : `${location.replace(/[\\/]+$/, "")}/SKILL.md`;
  return `Skill router: use the "${slug}" skill for this request (matched: ${matched}). Load it with skill_view when your skill list has it, else read ${file} with the file-read tool. Do not change its files unless the user asks to change this skill.${steps} Then answer the user's request directly without acknowledging this note.`;
}
