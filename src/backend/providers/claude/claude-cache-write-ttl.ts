import { getRecord } from "../../protocol";

const CLAUDE_CACHE_TTL_MS = { short: 5 * 60_000, long: 60 * 60_000 } as const;

export function claudeCacheWriteTtlMs(message: unknown): number | null {
  const written = getRecord(getRecord(message, "usage"), "cache_creation");
  const tokens = (key: string) => {
    const value = written?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  };
  if (tokens("ephemeral_5m_input_tokens") > 0) return CLAUDE_CACHE_TTL_MS.short;
  if (tokens("ephemeral_1h_input_tokens") > 0) return CLAUDE_CACHE_TTL_MS.long;
  return null;
}
