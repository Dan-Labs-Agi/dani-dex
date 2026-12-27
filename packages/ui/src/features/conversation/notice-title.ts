/**
 * A notice title names who failed (a provider, a run label). Some failure bodies already open with
 * that same name, so the title and the body say it twice: "Dani" above "Dani could not finish this
 * turn." reads as "Dani Dani could not finish this turn."
 *
 * Returns true when the body already opens with the title as a whole word, which is the case where
 * the title adds nothing and should not be drawn.
 */
export function repeatedNoticeTitle(title: string | null | undefined, body: string): boolean {
  const lead = (title ?? "").trim().toLowerCase();
  if (!lead) return false;
  const text = body.trimStart().toLowerCase();
  if (!text.startsWith(lead)) return false;
  const next = text.slice(lead.length, lead.length + 1);
  return next === "" || !/[\p{L}\p{N}]/u.test(next);
}
