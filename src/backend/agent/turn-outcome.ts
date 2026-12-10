/**
 * How a finished turn ended for the user. A turn that stops because the model
 * refused, hit a denial or needs a decision is not a completed task, even when
 * it answered in ordinary text.
 */
export type TurnOutcome = "done" | "blocked" | "needs_user" | "failed";

const BLOCKED =
  /\b(?:can(?:'|no|no)t help|cannot help|can't do that|unable to (?:help|do|complete|proceed)|not able to (?:help|do|proceed)|(?:must|have to) decline|declined|denied|not permitted|permission denied|blocked by (?:policy|safety|the sandbox)|safety (?:policy|filter|block)|won't (?:do|help)|refuse)\b/iu;
const NEEDS_USER =
  /\b(?:need(?:s)? (?:your|the user's) (?:approval|confirmation|decision|sign-in|input)|requires (?:your|user) (?:approval|confirmation)|waiting (?:on|for) (?:you|your)|please (?:confirm|approve|sign in)|sign in (?:to|with))\b/iu;

export function classifyTurnOutcome(text: string): TurnOutcome {
  const answer = text.trim();
  if (answer === "") return "done";
  if (BLOCKED.test(answer)) return "blocked";
  if (NEEDS_USER.test(answer)) return "needs_user";
  return "done";
}
