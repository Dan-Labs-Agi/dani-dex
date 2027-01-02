import {
  AMBIGUOUS_VERBS,
  ARTICLES,
  NOUN_ENDINGS,
  OPENING_VERBS,
  PAYMENT_VERBS,
  REMOVAL_VERBS,
  RISKY_VERBS,
} from "./safety-lists";
import type { Place } from "./screen-info";
import { firstMatch, tokens } from "./words";

export type Risk = { level: "none" } | { level: "confirm" | "payment"; word: string };

/** Up to this many words, a label reads as a button. Longer ones are usually a post or a message. */
const BUTTON_WORDS = 8;
const SHORT_WORDS = 3;

/** The part of a label that can be a command: all of a button's text, only the start of a long one. */
function command(label: string): string {
  const words = tokens(label);
  return (words.length <= BUTTON_WORDS ? words : words.slice(0, SHORT_WORDS)).join(" ");
}

/** `part` is the start of `all`. Skips nouns: "a post", "the call", "call history". */
function ambiguous(part: string[], all: string[], verbs: ReadonlySet<string> = AMBIGUOUS_VERBS): string | null {
  const found = part.find(
    (word, i) => verbs.has(word) && !ARTICLES.has(all[i - 1] ?? "") && !NOUN_ENDINGS.has(all[i + 1] ?? ""),
  );
  return found ?? null;
}

function pressing(label: string): string | null {
  const risky = firstMatch(command(label), RISKY_VERBS);
  if (risky !== null) return risky;
  const words = tokens(label);
  // "Post" and "Yes, post" are commands. "Anna liked your post about hiring" is not.
  return ambiguous(words.length <= SHORT_WORDS ? words : words.slice(0, 1), words);
}

/** A summary is a sentence about one step, so a verb anywhere in it counts. */
function doing(summary: string): string | null {
  const words = tokens(summary);
  return firstMatch(summary, RISKY_VERBS) ?? ambiguous(words, words);
}

/** The label names the button, so a summary that only opens something later acted on adds no risk. */
function purpose(summary: string): string | null {
  const words = tokens(summary);
  if (!OPENING_VERBS.has(words[0] ?? "")) return doing(summary);
  // Tapping a name in a call list can dial at once, so calls always ask.
  return ambiguous(words, words, new Set(["call"]));
}

/**
 * `label` is the text of the tapped element and its clickable ancestor, or null when it has none
 * (an unlabelled icon). Then only the summary decides.
 */
export function classifyRisk(label: string | null, summary: string, place: Place = "button"): Risk {
  const name = label?.trim() ? label : null;
  const paying =
    (name === null ? null : firstMatch(command(name), PAYMENT_VERBS)) ?? firstMatch(summary, PAYMENT_VERBS);
  if (paying !== null) return { level: "payment", word: paying };
  const word =
    place === "field"
      ? null
      : name === null
        ? doing(summary)
        : place === "opener"
          ? firstMatch(name, REMOVAL_VERBS)
          : (pressing(name) ?? purpose(summary));
  return word === null ? { level: "none" } : { level: "confirm", word };
}
