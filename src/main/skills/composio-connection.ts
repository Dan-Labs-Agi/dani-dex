import { type DynamicRecord, isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";

export interface ComposioConnection {
  active: boolean;
  failed: boolean;
  url: string | null;
}

export function composioAnswer(result: unknown): DynamicRecord | null {
  if (!isDynamicRecord(result)) return null;
  if (isDynamicRecord(result.structuredContent)) return result.structuredContent;
  if (!Array.isArray(result.content)) return null;
  for (const part of result.content) {
    if (!isDynamicRecord(part) || !isString(part.text)) continue;
    try {
      const parsed = JSON.parse(part.text);
      if (isDynamicRecord(parsed)) return parsed;
    } catch {}
  }
  return null;
}

function connectionEntry(answer: DynamicRecord, slug: string): DynamicRecord | null {
  const data = isDynamicRecord(answer.data) ? answer.data : answer;
  const { results } = data;
  if (Array.isArray(results))
    return results.filter(isDynamicRecord).find((entry) => entry.toolkit === slug || entry.slug === slug) ?? null;
  const entry = isDynamicRecord(results) ? results[slug] : null;
  return isDynamicRecord(entry) ? entry : null;
}

export function composioPage(value: unknown): string | null {
  const url = isString(value) ? URL.parse(value) : null;
  if (url?.protocol !== "https:" || url.username || url.password) return null;
  return url.hostname === "composio.dev" || url.hostname.endsWith(".composio.dev") ? url.toString() : null;
}

export function readComposioConnection(result: unknown, slug: string): ComposioConnection | null {
  const answer = composioAnswer(result);
  const entry = answer ? connectionEntry(answer, slug) : null;
  if (!entry) return null;
  const status = isString(entry.status) ? entry.status.toLowerCase() : "";
  return {
    active: status === "active" || status === "connected",
    failed: status === "failed" || status === "expired",
    url: composioPage(entry.redirect_url),
  };
}
