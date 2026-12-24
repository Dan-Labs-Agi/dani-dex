const LONGEST_WORD_WAIT = 80;
const LONGEST_LABEL_WAIT = 120;
const LONGEST_MARK_WAIT = 600;
const ROWS_OF_A_CLEAR_TABLE = 3;

const WORD_END =
  /[\s\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}、。，！？：；]/u;
const SENTENCE_END = /(?:^|\s)[\p{L}\p{N}'’-]+[.!?,;…]$/u;
const FENCE_LINE = /^(?:[ \t>]|[-+*] |\d{1,9}[.)] )*(`{3,}|~{3,})(.*)$/u;
const CLOSING_FENCE_LINE = /^[ \t>]*(?:`+|~+)[ \t]*$/u;
const TABLE_LINE = /^[ \t>]*\|/u;
const SIGNS_ONLY_LINE = /^[ \t]*(?:(?:[-+*>#]|\d{1,9}[.)])[ \t]*)+(?:\[[ xX]\][ \t]*)?$|^[ \t]*[-=*_]+[ \t]*$/u;
const BLOCK_START_LINE = /^[ \t>]*(?:[-+*]|\d{1,9}[.)]|#{1,6})[ \t]|^[ \t]*>/u;
const TRAILING_MARKS = /(^|\s)[*_~`]+\s*$/u;
const PLAIN_ADDRESS = /https?:\/\/[^\s<>]+/uy;

interface Fences {
  open: boolean;
  closedAt: number;
}

interface InlineMarks {
  open: string[];
  waitsAt: number | undefined;
}

export function clearTextLength(body: string): number {
  const lastLine = body.lastIndexOf("\n") + 1;
  const last = body.slice(lastLine);
  const earlierLines = body.slice(0, lastLine).split("\n").slice(0, -1);
  const fences = readFences(earlierLines);
  if (fences.open) {
    let end = CLOSING_FENCE_LINE.test(last) ? lastLine : body.length;
    while (body[end - 1] === "\n") end -= 1;
    return end;
  }
  if (openingFence(last)) return lastLine;
  const table = tableWaitsAt(earlierLines, last, lastLine);
  if (table !== undefined) return table;
  let end = wordEnd(body, lastLine);
  const block = Math.max(fences.closedAt, lastBlockStart(body.slice(0, end)));
  const waitsAt = inlineMarks(body.slice(block, end)).waitsAt;
  if (waitsAt !== undefined) end = block + waitsAt - trailingMarks(body.slice(block, block + waitsAt));
  const line = body.lastIndexOf("\n", end - 1) + 1;
  return SIGNS_ONLY_LINE.test(body.slice(line, end)) ? line : end;
}

export function closeOpenMarks(text: string): { text: string; added: number } {
  const fences = readFences(text.split("\n"));
  if (fences.open) return { text, added: 0 };
  const start = Math.max(Math.min(fences.closedAt, text.length), lastBlockStart(text));
  const open = inlineMarks(text.slice(start)).open;
  const hanging = trailingMarks(text.slice(start));
  if (open.length === 0 && hanging === 0) return { text, added: 0 };
  const kept = text.slice(0, text.length - hanging).trimEnd();
  const closed = kept + inlineMarks(kept.slice(start)).open.reverse().join("");
  return { text: closed, added: closed.length - text.length };
}

function trailingMarks(text: string): number {
  const marks = TRAILING_MARKS.exec(text);
  return marks ? marks[0].length - (marks[1]?.length ?? 0) : 0;
}

function openingFence(line: string): string | undefined {
  const [, mark, rest = ""] = FENCE_LINE.exec(line) ?? [];
  return mark?.startsWith("`") && rest.includes("`") ? undefined : mark;
}

function readFences(lines: readonly string[]): Fences {
  let fence: string | undefined;
  let closedAt = 0;
  let lineEnd = 0;
  for (const line of lines) {
    lineEnd += line.length + 1;
    if (fence === undefined) fence = openingFence(line);
    else if (CLOSING_FENCE_LINE.test(line) && line.includes(fence)) {
      fence = undefined;
      closedAt = lineEnd;
    }
  }
  return { open: fence !== undefined, closedAt };
}

function tableWaitsAt(earlierLines: readonly string[], last: string, lastLine: number): number | undefined {
  const lastIsRow = TABLE_LINE.test(last);
  if (!lastIsRow && last !== "") return undefined;
  let rows = 0;
  let start = lastLine;
  for (let index = earlierLines.length - 1; index >= 0; index -= 1) {
    const line = earlierLines[index] ?? "";
    if (!TABLE_LINE.test(line)) break;
    rows += 1;
    start -= line.length + 1;
  }
  if (rows === 0 && !lastIsRow) return undefined;
  return rows < ROWS_OF_A_CLEAR_TABLE ? start : lastLine;
}

function wordEnd(body: string, lastLine: number): number {
  if (SENTENCE_END.test(body.slice(Math.max(lastLine, body.length - LONGEST_WORD_WAIT)))) return body.length;
  for (let index = body.length; index > lastLine; index -= 1) {
    if (body.length - index > LONGEST_WORD_WAIT) return body.length;
    if (WORD_END.test(body[index - 1] ?? "")) return index;
  }
  return lastLine;
}

function lastBlockStart(text: string): number {
  if (/\n[ \t]*\n[ \t]*$/u.test(text)) return text.length;
  let end = text.trimEnd().length;
  while (end > 0) {
    const lineStart = text.lastIndexOf("\n", end - 1) + 1;
    const line = text.slice(lineStart, end);
    if (!line.trim()) return end;
    if (TABLE_LINE.test(line)) return text.lastIndexOf("|", end) + 1;
    if (BLOCK_START_LINE.test(line)) return lineStart;
    end = lineStart - 1;
  }
  return 0;
}

function inlineMarks(text: string): InlineMarks {
  const open: string[] = [];
  let index = 0;
  while (index < text.length) {
    const character = text[index] ?? "";
    const pair = text.slice(index, index + 2);
    if (pair === "\\(" || pair === "\\[" || pair === "$$") {
      const close = text.indexOf(pair === "$$" ? "$$" : pair === "\\(" ? "\\)" : "\\]", index + 2);
      if (close < 0 && mayWait(text, index)) return { open, waitsAt: index };
      index = close < 0 ? index + 2 : close + 2;
      continue;
    }
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character === "`") {
      const mark = runAt(text, index);
      const close = closingRun(text, mark, index + mark.length);
      if (close < 0) {
        if (mayWait(text, index) && text.slice(index + mark.length).trim()) open.push(mark);
        return { open, waitsAt: undefined };
      }
      index = close + mark.length;
      continue;
    }
    if (character === "[") {
      const end = linkEnd(text, index);
      if (end === undefined && mayWait(text, index)) {
        const before = text[index - 1];
        return { open, waitsAt: before === "!" || before === "@" ? index - 1 : index };
      }
      index = end ?? index + 1;
      continue;
    }
    PLAIN_ADDRESS.lastIndex = index;
    const address = character === "h" ? PLAIN_ADDRESS.exec(text) : null;
    if (address) {
      index += address[0].replace(/[*_~]+$/u, "").length;
      continue;
    }
    if (character === "*" || character === "_" || pair === "~~") {
      const mark = runAt(text, index);
      readEmphasis(open, mark, text[index - 1], text[index + mark.length]);
      index += mark.length;
      continue;
    }
    index += 1;
  }
  return { open, waitsAt: undefined };
}

function mayWait(text: string, from: number): boolean {
  return text.length - from <= LONGEST_MARK_WAIT;
}

function runAt(text: string, index: number): string {
  let end = index + 1;
  while (text[end] === text[index]) end += 1;
  return text.slice(index, end);
}

function closingRun(text: string, mark: string, from: number): number {
  let index = text.indexOf(mark, from);
  while (index >= 0) {
    const run = runAt(text, index);
    if (run.length === mark.length) return index;
    index = text.indexOf(mark, index + run.length);
  }
  return -1;
}

function linkEnd(text: string, start: number): number | undefined {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === "\\") index += 1;
    else if (text[index] === "[") depth += 1;
    else if (text[index] === "]") {
      depth -= 1;
      if (depth > 0) continue;
      const next = text[index + 1];
      if (next === undefined) return undefined;
      if (next !== "(") return start + 1;
      const close = text.indexOf(text[index + 2] === "<" ? ">)" : ")", index + 2);
      return close < 0 ? undefined : close + (text[index + 2] === "<" ? 2 : 1);
    }
  }
  return text.length - start > LONGEST_LABEL_WAIT ? start + 1 : undefined;
}

function readEmphasis(open: string[], mark: string, before: string | undefined, after: string | undefined): void {
  const sign = mark[0] ?? "";
  const leftFlanking = !isSpace(after) && (!isPunctuation(after) || isSpace(before) || isPunctuation(before));
  const rightFlanking = !isSpace(before) && (!isPunctuation(before) || isSpace(after) || isPunctuation(after));
  const opens = leftFlanking && (sign !== "_" || !rightFlanking || isPunctuation(before));
  const closes = rightFlanking && (sign !== "_" || !leftFlanking || isPunctuation(after));
  let rest = mark.length;
  while (closes && rest > 0) {
    const opener = open.findLastIndex((candidate) => candidate.startsWith(sign));
    if (opener < 0) break;
    const left = (open[opener]?.length ?? 0) - rest;
    rest = Math.max(0, -left);
    open.splice(opener, open.length, ...(left > 0 ? [sign.repeat(left)] : []));
  }
  if (opens && rest > 0) open.push(sign.repeat(rest));
}

function isSpace(value: string | undefined): boolean {
  return value === undefined || /\s/u.test(value);
}

function isPunctuation(value: string | undefined): boolean {
  return value !== undefined && /[\p{P}\p{S}]/u.test(value);
}
