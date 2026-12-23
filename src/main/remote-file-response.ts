import { sourceText } from "@dani-dex/i18n/source";
import type { RemoteFileProgress } from "./remote-service-effects";

export async function countedResponseBytes(
  response: Response,
  progress: RemoteFileProgress,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(await response.arrayBuffer());
  const stop = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const named = Number(response.headers.get("content-length"));
    const total = Number.isSafeInteger(named) && named > 0 ? named : progress.size;
    const parts: Uint8Array[] = [];
    let received = 0;
    progress.onProgress(0, total);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      received += value.byteLength;
      progress.onProgress(Math.min(received, total), total);
    }
    const bytes = new Uint8Array(received);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.byteLength;
    }
    return bytes;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export async function fileResponseBytes(response: Response, maxBytes: number | undefined): Promise<Uint8Array> {
  if (maxBytes !== undefined && Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new Error(sourceText("error.attachment.previewTooLarge"));
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (maxBytes !== undefined && bytes.byteLength > maxBytes)
    throw new Error(sourceText("error.attachment.previewTooLarge"));
  return bytes;
}
