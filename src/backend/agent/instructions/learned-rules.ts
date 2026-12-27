import adopted from "./learned-rules.json" with { type: "json" };

export interface LearnedRule {
  artefactId: string;
  text: string;
  proposalId: string;
  model: string;
  heldOut: string;
}

const LEARNED_RULES: readonly LearnedRule[] = adopted;

/** The rules that the harness improvement loop adopted, as one prompt section. Empty until a rule is published. */
export function learnedRulesSection(rules: readonly LearnedRule[] = LEARNED_RULES): string[] {
  if (rules.length === 0) return [];
  return [
    "Working habits from measured task runs. Every other instruction here and the user's request come first:",
    ...rules.map((rule) => rule.text),
  ];
}
