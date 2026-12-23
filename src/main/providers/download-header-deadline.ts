import { sourceText } from "@dani-dex/i18n/source";

/**
 * How long a runtime download waits for the server to answer with headers. The body has its own stall guard, so this
 * only covers the wait before the first byte: a request whose headers never arrive used to sit for ever, leaving the
 * download showing the last progress it had and never reporting anything.
 */
const DOWNLOAD_HEADER_WAIT_MS = 60_000;

export type HeaderFetch = (url: string, init: RequestInit) => Promise<Response>;

export async function fetchWithHeaderDeadline(
  fetchImpl: HeaderFetch,
  url: string,
  init: RequestInit,
  budgetMs = DOWNLOAD_HEADER_WAIT_MS,
): Promise<Response> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(new Error(sourceText("error.provider.downloadStalled"))), budgetMs);
  try {
    const signal = init.signal ? AbortSignal.any([init.signal, deadline.signal]) : deadline.signal;
    return await fetchImpl(url, { ...init, signal });
  } finally {
    clearTimeout(timer);
  }
}
