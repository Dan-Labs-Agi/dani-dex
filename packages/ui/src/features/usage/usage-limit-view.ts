import { usageTone } from "@dani-dex/team-client/plan-limits";
import type { TextValue } from "../../text";
import {
  type AccountUsageProviderRow,
  type AccountUsageWindowRow,
  formatUsageResetIn,
} from "../account/account-usage-view";
import type { MediaCreditsRailRow } from "../window/PageRail";

export type LimitState = "neutral" | "warning" | "critical";

export function limitState(remainingPercent: number): LimitState {
  if (remainingPercent <= 0) return "critical";
  return usageTone(remainingPercent) === "neutral" ? "neutral" : "warning";
}

export function reportingRows(usageRows: readonly AccountUsageProviderRow[]): AccountUsageProviderRow[] {
  const rows = usageRows.filter((row) => row.reportsUsage && (row.windows.length > 0 || row.readFailed));
  const owner = (row: AccountUsageProviderRow) =>
    rows.find((other) => other.accountId === null && other.provider === row.sharedQuotaWith);
  return rows.filter((row) => !owner(row)).flatMap((row) => [row, ...rows.filter((other) => owner(other) === row)]);
}

function leastRemainingWindow(windows: readonly AccountUsageWindowRow[]): AccountUsageWindowRow | undefined {
  return windows.reduce<AccountUsageWindowRow | undefined>(
    (most, window) => (most && most.remainingPercent <= window.remainingPercent ? most : window),
    undefined,
  );
}

export function mostUsedWindow(row: AccountUsageProviderRow): AccountUsageWindowRow | undefined {
  return leastRemainingWindow([...row.windows, ...row.ringWindows]);
}

export function mostUsedRingWindow(row: AccountUsageProviderRow): AccountUsageWindowRow | undefined {
  return leastRemainingWindow(row.ringWindows.length > 0 ? row.ringWindows : row.windows);
}

export function mediaCreditsRemaining(row: MediaCreditsRailRow): number | null {
  if (row.quota === null) return row.available > 0 ? null : 0;
  return row.quota > 0 ? Math.min(100, Math.round((row.available / row.quota) * 100)) : 0;
}

export function mostUsedMediaCredits(rows: readonly MediaCreditsRailRow[]): MediaCreditsRailRow | undefined {
  const remaining = (row: MediaCreditsRailRow) => mediaCreditsRemaining(row) ?? 100;
  return rows.reduce<MediaCreditsRailRow | undefined>(
    (most, row) => (most && remaining(most) <= remaining(row) ? most : row),
    undefined,
  );
}

export function usageResetInText(window: AccountUsageWindowRow, now: number, text: TextValue): string | null {
  const time = formatUsageResetIn(window.resetsAt, now, text);
  return time && text.t("account.usage.card.resetIn", { time });
}

export function usageResetsAtText(window: AccountUsageWindowRow, text: TextValue): string | undefined {
  return window.resetsAtLabel ? text.t("account.usage.resetsAt", { time: window.resetsAtLabel }) : undefined;
}
