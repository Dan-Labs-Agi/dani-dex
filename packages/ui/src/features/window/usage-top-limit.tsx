import { Show } from "solid-js";
import type { TextValue } from "../../text";
import type { AccountUsageProviderRow } from "../account/account-usage-view";
import { type LimitState, mediaCreditsRemaining, mostUsedRingWindow, reportingRows } from "../usage/usage-limit-view";
import type { MediaCreditsRailRow } from "./PageRail";
import "./usage-summary.css";

const RING_CAP = 1.45;

interface TopUsageLimit {
  name: string;
  remainingPercent: number;
  resetsAt: number | null;
  resetsAtLabel: string | null;
}

export function topUsageLimit(
  usageRows: readonly AccountUsageProviderRow[],
  mediaCredits: readonly MediaCreditsRailRow[],
  t: TextValue["t"],
): TopUsageLimit | undefined {
  const limits = reportingRows(usageRows).flatMap((row): TopUsageLimit[] => {
    const window = mostUsedRingWindow(row);
    if (!window) return [];
    const name = t("account.usage.window.group", { group: row.name, window: window.label });
    const { remainingPercent, resetsAt, resetsAtLabel } = window;
    return [{ name, remainingPercent, resetsAt, resetsAtLabel }];
  });
  for (const row of mediaCredits) {
    const remainingPercent = mediaCreditsRemaining(row);
    if (row.quota === null || remainingPercent === null) continue;
    limits.push({ name: row.name, remainingPercent, resetsAt: null, resetsAtLabel: null });
  }
  return limits.reduce<TopUsageLimit | undefined>(
    (most, limit) => (most && most.remainingPercent <= limit.remainingPercent ? most : limit),
    undefined,
  );
}

export function UsageLimitRing(props: { usedPercent: number | undefined; state: LimitState; unavailable?: boolean }) {
  return (
    <svg class="usage-summary-ring" viewBox="0 0 24 24" aria-hidden="true" data-state={props.state}>
      <circle
        class="usage-summary-ring-track"
        cx="12"
        cy="12"
        r="11"
        pathLength={100}
        stroke-dasharray={props.unavailable ? "4 6" : undefined}
      />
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
