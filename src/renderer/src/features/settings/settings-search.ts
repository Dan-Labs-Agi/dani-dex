const EXACT_ONLY_LENGTH = 1;
const TYPO_LENGTH = 5;
const LONG_TYPO_LENGTH = 8;

export interface SettingsSearchEntry<Item> {
  item: Item;
  title: string;
  words: string;
  page: string;
  help: string;
}

interface IndexedEntry<Item> {
  item: Item;
  fields: readonly { tokens: readonly string[]; exact: number; start: number }[];
}

export interface SettingsSearchIndex<Item> {
  entries: readonly IndexedEntry<Item>[];
  vocabulary: ReadonlySet<string>;
}

export interface SettingsSearchHits<Item> {
  items: Item[];
  corrected: string | null;
}

export interface OfferedOption {
  label: string;
  words?: string | undefined;
  generic?: boolean | undefined;
  active: boolean;
}

export interface OfferedRow {
  title: string;
  words: string;
  options: readonly OfferedOption[];
}

function normalToken(token: string): string {
  const plain = token.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC").toLowerCase();
  return plain.length > 3 && plain.endsWith("s") && !plain.endsWith("ss") ? plain.slice(0, -1) : plain;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

export function searchTokens(text: string): string[] {
  return [...segmenter.segment(text)].flatMap((part) => (part.isWordLike ? [normalToken(part.segment)] : []));
}

export function buildSettingsIndex<Item>(entries: readonly SettingsSearchEntry<Item>[]): SettingsSearchIndex<Item> {
  const vocabulary = new Set<string>();
  const indexed = entries.map((entry) => ({
    item: entry.item,
    fields: [
      { tokens: searchTokens(entry.title), exact: 100, start: 76 },
      { tokens: searchTokens(entry.words), exact: 88, start: 60 },
      { tokens: searchTokens(entry.page), exact: 62, start: 32 },
      { tokens: searchTokens(entry.help), exact: 30, start: 16 },
    ],
  }));
  for (const entry of indexed) {
    for (const field of entry.fields) for (const token of field.tokens) vocabulary.add(token);
  }
  return { entries: indexed, vocabulary };
}

function scoreOf(entry: IndexedEntry<unknown>, needle: string): number {
  let best = 0;
  for (const field of entry.fields) {
    if (field.tokens.includes(needle)) best = Math.max(best, field.exact);
    else if (needle.length > EXACT_ONLY_LENGTH && field.tokens.some((token) => token.startsWith(needle)))
      best = Math.max(best, field.start);
  }
  return best;
}

function editDistance(from: string, to: string, limit: number): number {
  if (Math.abs(from.length - to.length) > limit) return limit + 1;
  let beforeLast: number[] = [];
  let last = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let row = 1; row <= from.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= to.length; column += 1) {
      const same = from[row - 1] === to[column - 1];
      let cost = Math.min(
        (last[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (last[column - 1] ?? 0) + (same ? 0 : 1),
      );
      const swapped = row > 1 && column > 1 && from[row - 1] === to[column - 2] && from[row - 2] === to[column - 1];
      if (swapped) cost = Math.min(cost, (beforeLast[column - 2] ?? 0) + 1);
      current.push(cost);
    }
    beforeLast = last;
    last = current;
  }
  return last[to.length] ?? limit + 1;
}

function nearestWord(token: string, vocabulary: ReadonlySet<string>): string | null {
  let nearest: string | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const word of vocabulary) {
    if (word.startsWith(token)) return token;
    const length = Math.max(word.length, token.length);
    const limit = length >= LONG_TYPO_LENGTH ? 2 : length >= TYPO_LENGTH ? 1 : 0;
    if (limit === 0) continue;
    const distance = editDistance(token, word, limit);
    if (distance > limit || distance >= nearestDistance) continue;
    nearest = word;
    nearestDistance = distance;
  }
  return nearest;
}

export function correctedTokens(tokens: readonly string[], vocabulary: ReadonlySet<string>): string[] {
  return tokens.map((token) => nearestWord(token, vocabulary) ?? token);
}

function rankEntries<Item>(index: SettingsSearchIndex<Item>, tokens: readonly string[], every: boolean): Item[] {
  return index.entries
    .map((entry) => {
      const scores = tokens.map((token) => scoreOf(entry, token));
      const matches = every ? scores.every((score) => score > 0) : scores.some((score) => score > 0);
      return { item: entry.item, score: matches ? scores.reduce((sum, score) => sum + score, 0) : 0 };
    })
    .filter((hit) => hit.score > 0)
    .sort((left, right) => right.score - left.score)
    .map((hit) => hit.item);
}

export function searchSettings<Item>(
  index: SettingsSearchIndex<Item>,
  query: string,
  smallWords: ReadonlySet<string>,
): SettingsSearchHits<Item> {
  const all = searchTokens(query);
  const meaningful = all.filter((token) => !smallWords.has(token));
  const tokens = meaningful.length > 0 ? meaningful : all;
  if (tokens.length === 0) return { items: [], corrected: null };
  const exact = rankEntries(index, tokens, true);
  if (exact.length > 0) return { items: exact, corrected: null };
  const corrected = correctedTokens(tokens, index.vocabulary);
  const changed = corrected.some((token, position) => token !== tokens[position]);
  const near = changed ? rankEntries(index, corrected, true) : [];
  const items = near.length > 0 ? near : rankEntries(index, corrected, false);
  return { items, corrected: changed && items.length > 0 ? corrected.join(" ") : null };
}

function hasToken(tokens: readonly string[], needle: string): boolean {
  return tokens.some((token) => token === needle || (needle.length > 2 && token.startsWith(needle)));
}

export function offeredValue<Row extends OfferedRow>(
  rows: readonly Row[],
  query: string,
  vocabulary: ReadonlySet<string>,
  smallWords: ReadonlySet<string>,
  switchWords: ReadonlySet<string>,
): { row: Row; option: number } | null {
  const typed = searchTokens(query);
  const tokens = typed.map((token) => (smallWords.has(token) ? token : (nearestWord(token, vocabulary) ?? token)));
  let best: { row: Row; option: number } | null = null;
  let bestScore = 0;
  for (const row of rows) {
    const title = searchTokens(row.title);
    const words = searchTokens(row.words);
    for (const [position, option] of row.options.entries()) {
      const value = searchTokens(`${option.label} ${option.words ?? ""}`);
      const named = tokens.filter(
        (token) => value.includes(token) && (!smallWords.has(token) || switchWords.has(token)),
      );
      if (named.length === 0) continue;
      const rest = tokens.filter((token) => !value.includes(token) && !smallWords.has(token));
      const namesValue = !option.generic && named.some((token) => !smallWords.has(token));
      if (rest.length === 0 && !namesValue) continue;
      if (!rest.every((token) => hasToken(title, token) || hasToken(words, token))) continue;
      const score = named.length * 10 + rest.filter((token) => hasToken(title, token)).length * 4 + rest.length + 1;
      if (score <= bestScore) continue;
      best = { row, option: position };
      bestScore = score;
    }
  }
  return best && !best.row.options[best.option]?.active ? best : null;
}
