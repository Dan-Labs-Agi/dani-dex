/** The part of `fetch` that the cloud calls use. */
export type Fetch = (
  url: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Uint8Array<ArrayBuffer>;
    signal?: AbortSignal;
  },
) => Promise<{ status: number; ok: boolean; text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer> }>;

/** One request, headers and body together, within `timeoutMs`. */
export async function request<T>(
  fetch: Fetch,
  url: string,
  init: Parameters<Fetch>[1],
  timeoutMs: number,
  read: (response: Awaited<ReturnType<Fetch>>) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await read(await fetch(url, { ...init, signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}
