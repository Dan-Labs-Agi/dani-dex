/**
 * `{{vault:<id>}}` placeholders. Models only ever see and emit these; the value is swapped in at
 * the moment of typing and never travels back.
 */
export const placeholderOf = (id: string) => `{{vault:${id}}}`;

/** The entry id when `text` is exactly one placeholder (surrounding spaces allowed), else null. */
export const wholePlaceholder = (text: string): string | null =>
  /^\{\{vault:([a-z0-9_]{1,32})\}\}$/.exec(text.trim())?.[1] ?? null;

/** True when `text` contains anything that looks like a placeholder, well-formed or not. */
export const mentionsPlaceholder = (text: string): boolean => /\{\{\s*vault/i.test(text);

/** The note appended to the task so a model can choose a secret by label. Labels only, never values. */
export function placeholderHint(entries: ReadonlyArray<readonly [id: string, label: string]>): string {
  if (!entries.length) return "";
  return (
    "\n\nSaved secrets. Never type a password, PIN or code yourself. To fill one, use input_text " +
    "with exactly its placeholder and nothing else:\n" +
    entries.map(([id, label]) => `- ${placeholderOf(id)}: ${label}`).join("\n")
  );
}

/** Turns a user label into an id: lowercase letters, digits and underscores, max 32. */
export const placeholderId = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32) || "secret";
