import { usageTone } from "@dani-dex/team-client/plan-limits";
import { Show } from "solid-js";
import type { TextValue } from "../../text";
import type { AccountUsageProviderRow } from "../account/account-usage-view";
import type { MediaCreditsRailRow } from "./PageRail";
import "./usage-summary.css";

const RING_CAP = 1.45;

type UsageLimitState = "neutral" | "warning" | "critical";

interface TopUsageLimit {
  name: string;
  remainingPercent: number;
  resetsAt: number | null;
  resetsAtLabel: string | null;
}

export function usageLimitState(remainingPercent: number): UsageLimitState {
  if (remainingPercent <= 0) return "critical";
  return usageTone(remainingPercent) === "neutral" ? "neutral" : "warning";
}

function reportingRows(usageRows: readonly AccountUsageProviderRow[]): AccountUsageProviderRow[] {
  const rows = usageRows.filter((row) => row.reportsUsage && (row.windows.length > 0 || row.readFailed));
  const owner = (row: AccountUsageProviderRow) =>
    rows.find((other) => other.accountId === null && other.provider === row.sharedQuotaWith);
  return rows.filter((row) => !owner(row)).flatMap((row) => [row, ...rows.filter((other) => owner(other) === row)]);
}

function teamCreditsRemaining(row: MediaCreditsRailRow, quota: number): number {
  return quota > 0 ? Math.min(100, Math.round((row.available / quota) * 100)) : 0;
}

export function topUsageLimit(
  usageRows: readonly AccountUsageProviderRow[],
  mediaCredits: readonly MediaCreditsRailRow[],
  t: TextValue["t"],
): TopUsageLimit | undefined {
  const limits: TopUsageLimit[] = reportingRows(usageRows).flatMap((row) =>
    (row.ringWindows.length > 0 ? row.ringWindows : row.windows).map((window) => ({
      name: t("account.usage.window.group", { group: row.name, window: window.label }),
      remainingPercent: window.remainingPercent,
      resetsAt: window.resetsAt,
      resetsAtLabel: window.resetsAtLabel,
    })),
  );
  for (const row of mediaCredits) {
    if (row.quota === null) continue;
    const remainingPercent = teamCreditsRemaining(row, row.quota);
    limits.push({ name: row.name, remainingPercent, resetsAt: null, resetsAtLabel: null });
  }
  return limits.reduce<TopUsageLimit | undefined>(
    (most, limit) => (most && most.remainingPercent <= limit.remainingPercent ? most : limit),
    undefined,
  );
}

export function UsageLimitRing(props: { usedPercent: number; state: UsageLimitState }) {
  return (
    <svg class="usage-summary-ring" viewBox="0 0 24 24" aria-hidden="true" data-state={props.state}>
      <circle class="usage-summary-ring-track" cx="12" cy="12" r="11" pathLength={100} />
      <Show when={props.usedPercent}>
        {(used) => (
          <circle
            class="usage-summary-ring-arc"
            cx="12"
            cy="12"
            r="11"
            pathLength={100}
            stroke-dasharray={used() >= 100 ? "100 0" : `${Math.max(0.01, used() - 2 * RING_CAP)} 100`}
            stroke-dashoffset={used() >= 100 ? 0 : -RING_CAP}
          />
        )}
      </Show>
    </svg>
  );
}
