// Per-account daily cap on the hosted free chat. Free chat is free for every
// login, and the free pool behind it is shared, so one account must not be able
// to spend it for everyone. Enforced, not a warning: over the cap is a 429.

/** Free messages one account may send in a day. */
export const FREE_CHAT_DAILY_LIMIT = 300;

export interface FreeChatQuota {
  readonly allowed: boolean;
  readonly used: number;
  readonly limit: number;
}

interface QuotaStatement {
  bind(...values: unknown[]): { first<T>(): Promise<T | null> };
}

export interface QuotaDatabase {
  prepare(query: string): QuotaStatement;
}

/** The UTC day, so the cap turns over at the same moment for every account. */
export function quotaDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Count one message against the account's day and say whether it may go ahead.
 * The upsert is one statement so two messages arriving together cannot both
 * read the same count and slip past the cap.
 */
export async function reserveFreeChat(
  db: QuotaDatabase,
  userId: string,
  limit: number = FREE_CHAT_DAILY_LIMIT,
  day: string = quotaDay(),
): Promise<FreeChatQuota> {
  const row = await db
    .prepare(
      "INSERT INTO free_chat_usage (user_id, day, used) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET used = used + 1 RETURNING used",
    )
    .bind(userId, day)
    .first<{ used: number }>();
  const used = Number(row?.used ?? 1);
  return { allowed: used <= limit, used, limit };
}

/** The same answer with the count attached, so a client can show it. */
export function withQuotaHeaders(response: Response, quota: FreeChatQuota): Response {
  const headers = new Headers(response.headers);
  headers.set("x-free-chat-limit", String(quota.limit));
  headers.set("x-free-chat-used", String(quota.used));
  headers.set("x-free-chat-remaining", String(Math.max(0, quota.limit - quota.used)));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
