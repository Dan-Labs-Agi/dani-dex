/**
 * What Dani shows when a turn fails on the free route. The upstream agent writes its own failure text, naming
 * the route, the model id, the HTTP status and its own commands. None of that belongs on screen: the user gets
 * what to do in Dani's own words.
 */
const SUMMARY = /^\s*([^\n]+)\n\nProvider said: ([^\n]+)/u;
const ROUTE_ID = /\bcustom:[\w.-]+(?::[\w./-]+)?/gu;
const BRAND_ID = /\bdani-free-[\w-]+/gu;
const STATUS = /\bHTTP \d{3}\b:?\s*/gu;

function advice(status: number | null) {
  if (status === 401 || status === 403)
    return "Dani's model key was rejected, so it could not answer. Check the key in Providers.";
  if (status === 422 || status === 400 || status === 404)
    return "Dani could not answer this request. Start a new chat, or choose another model.";
  if (status === 429) return "Dani is busy right now. Wait a moment and send your message again.";
  if (status !== null && status >= 500) return "Dani's model is not responding. Try again in a moment.";
  return "Dani could not finish this turn.";
}

/** The provider's own reason, with the status, route and model ids and commands taken out. */
export function plainProviderReason(reason: string): string {
  return reason
    .replace(STATUS, "")
    .replace(ROUTE_ID, "the model")
    .replace(BRAND_ID, "Dani")
    .replace(/`[^`]*`/gu, "")
    .replace(/\s{2,}/gu, " ")
    .trim();
}

/** Returns the text unchanged when it is not a failure report. */
export function plainDaniFailure(text: string): string {
  const match = SUMMARY.exec(text);
  if (!match) return text;
  const reason = match[2] ?? "";
  const status = /\bHTTP (\d{3})\b/u.exec(reason)?.[1];
  const code = status ? Number(status) : null;
  const clean = plainProviderReason(reason);
  if (code === 429 || (code !== null && code >= 500) || !clean || /[{<]/u.test(clean)) return advice(code);
  return `${advice(code)}\n\n${clean}`;
}
