import { ProviderLogo, type ProviderLogoVariant } from "@dani-dex/brand";
import { Button, Coins, MotionTooltip, Popover } from "@dani-dex/ui";
import { ContentExitMotion } from "@dani-dex/ui/menu-motion";
import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { createScrollFades } from "../../components/createScrollFades";
import { useText } from "../../text";
import { type AccountUsageProviderRow, accountUsageRowKey } from "../account/account-usage-view";
import { createResetClock, UsageBar, useUsedPercent } from "../usage/UsageLimits";
import {
  type LimitState,
  limitState,
  mediaCreditsRemaining,
  mostUsedMediaCredits,
  mostUsedRingWindow,
  mostUsedWindow,
  reportingRows,
  usageResetInText,
  usageResetsAtText,
} from "../usage/usage-limit-view";
import type { CustomAgentUsageRailRow, MediaCreditsRailRow, PageRailProps } from "./PageRail";
import "./usage-summary.css";

const RING_CAP = 1.45;

export type UsageSummaryProps = Pick<
  PageRailProps,
  | "usageRows"
  | "customAgentUsage"
  | "mediaCredits"
  | "onMediaCredits"
  | "onUsage"
  | "onCredits"
  | "creditBalance"
  | "creditWelcome"
  | "creditAgents"
  | "onCreditAgentsChange"
  | "creditAsk"
  | "onCreditAskChange"
  | "creditWalletName"
  | "onCreditMove"
  | "onCreditPrices"
  | "creditModels"
> & { creditsCurrent: boolean };

interface TopLimit {
  name: string;
  remainingPercent: number;
  resetsAtLabel: string | null;
}

function UsageRing(props: { usedPercent: number | undefined; state: LimitState; unavailable: boolean }) {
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

function OverallRow(props: {
  provider: ProviderLogoVariant;
  name: string;
  detail: string;
  value?: string | undefined;
  remainingPercent?: number | undefined;
  reset?: string | null;
  resetTitle?: string | undefined;
}) {
  return (
    <li class="usage-summary-row">
      <ProviderLogo provider={props.provider} class="usage-summary-row-logo" />
      <div class="usage-summary-row-line">
        <span class="usage-summary-row-name" title={props.name}>
          <bdi>{props.name}</bdi>
        </span>
        <Show when={props.value}>
          {(value) => (
            <strong class="usage-limits-value" data-state={limitState(props.remainingPercent ?? 100)}>
              <bdi>{value()}</bdi>
            </strong>
          )}
        </Show>
      </div>
      <Show when={props.remainingPercent !== undefined}>
        <UsageBar remainingPercent={props.remainingPercent ?? 100} />
      </Show>
      <div class="usage-summary-row-line">
        <span class="usage-limits-name" title={props.detail}>
          <bdi>{props.detail}</bdi>
        </span>
        <Show when={props.reset}>
          {(reset) => (
            <span class="usage-limits-reset" title={props.resetTitle}>
              <bdi>{reset()}</bdi>
            </span>
          )}
        </Show>
      </div>
    </li>
  );
}

function AccountRow(props: { row: AccountUsageProviderRow; now: number }) {
  const text = useText();
  const used = useUsedPercent();
  const most = () => mostUsedWindow(props.row);
  return (
    <Show
      when={most()}
      fallback={
        <OverallRow provider={props.row.provider} name={props.row.name} detail={text.t("account.usage.readFailed")} />
      }
    >
      {(window) => (
        <OverallRow
          provider={props.row.provider}
          name={props.row.name}
          detail={window().label}
          value={used(window().remainingPercent)}
          remainingPercent={window().remainingPercent}
          reset={usageResetInText(window(), props.now, text)}
          resetTitle={usageResetsAtText(window(), text)}
        />
      )}
    </Show>
  );
}

function CustomAgentsRow(props: { agents: readonly CustomAgentUsageRailRow[] }) {
  const { t, format } = useText();
  const only = () => (props.agents.length === 1 ? props.agents[0] : undefined);
  return (
    <OverallRow
      provider="acp"
      name={only()?.name ?? t("customProvider.agents.title")}
      detail={
        only()
          ?.text.trim()
          .split(/\s*\n\s*/)
          .join(" · ") ?? format.list(props.agents.map((agent) => agent.name))
      }
    />
  );
}

function MediaCreditsRow(props: { row: MediaCreditsRailRow }) {
  const { t, format } = useText();
  const used = useUsedPercent();
  const remaining = () => mediaCreditsRemaining(props.row) ?? 100;
  return (
    <Show
      when={props.row.quota !== null}
      fallback={
        <OverallRow
          provider={props.row.provider}
          name={props.row.name}
          detail={t("account.usage.card.mediaCreditsLeft")}
          value={format.number(props.row.available)}
          remainingPercent={mediaCreditsRemaining(props.row) ?? undefined}
        />
      }
    >
      <OverallRow
        provider={props.row.provider}
        name={props.row.name}
        detail={t("account.usage.card.teamCredits", {
          credits: format.number(props.row.available),
          quota: format.number(props.row.quota ?? 0),
        })}
        value={used(remaining())}
        remainingPercent={remaining()}
      />
    </Show>
  );
}

function OverallList(props: { rows: readonly AccountUsageProviderRow[]; summary: UsageSummaryProps }) {
  const { t } = useText();
  const agents = () => props.summary.customAgentUsage ?? [];
  const media = () => mostUsedMediaCredits(props.summary.mediaCredits ?? []);
  const now = createResetClock();
  const fades = createScrollFades();
  onCleanup(() => fades.stop());
  const count = () => props.rows.length + (agents().length > 0 ? 1 : 0) + (media() ? 1 : 0);
  createEffect(count, () => fades.remeasure());
  return (
    <Show when={count() > 0} fallback={<p class="usage-summary-note">{t("account.usage.empty")}</p>}>
      <ul
        class={["usage-summary-rows", fades.classes()]}
        aria-label={t("account.usage.providers")}
        ref={(element) => fades.bind(element)}
        onScroll={fades.measure}
      >
        <For each={props.rows} keyed={accountUsageRowKey}>
          {(row) => <AccountRow row={row()} now={now()} />}
        </For>
        <Show when={agents().length > 0}>
          <CustomAgentsRow agents={agents()} />
        </Show>
        <Show when={media()}>{(row) => <MediaCreditsRow row={row()} />}</Show>
      </ul>
    </Show>
  );
}

function CreditsLine(props: { summary: UsageSummaryProps; onBuy: () => void }) {
  const { t, format } = useText();
  return (
    <div class="usage-summary-credits">
      <Coins aria-hidden="true" />
      <span class="usage-summary-credits-name">{t("app.rail.credits")}</span>
      <Show when={props.summary.creditBalance !== undefined}>
        <span class="usage-summary-credits-number">
          {format.number(props.summary.creditBalance ?? 0, { maximumFractionDigits: 2 })}
        </span>
      </Show>
      <Button
        type="button"
        variant="secondary"
        size="xs"
        aria-current={props.summary.creditsCurrent ? "page" : undefined}
        onClick={props.onBuy}
      >
        {t("app.rail.creditsBuy")}
      </Button>
    </div>
  );
}

function UsageCard(props: {
  summary: UsageSummaryProps;
  rows: readonly AccountUsageProviderRow[];
  onLeave: (action: () => void) => void;
  onUsage: () => void;
}) {
  const { t } = useText();
  let card: HTMLElement | undefined;
  onSettled(() => card?.focus({ preventScroll: true }));
  return (
    <Popover.Content
      ref={(element) => {
        card = element;
      }}
      class="ui-popover-menu-surface usage-summary-card"
    >
      <ContentExitMotion panel={() => card} />
      <Popover.Title class="usage-summary-title">{t("account.usage.title")}</Popover.Title>
      <OverallList rows={props.rows} summary={props.summary} />
      <Show when={props.summary.onCredits}>
        {(onCredits) => <CreditsLine summary={props.summary} onBuy={() => props.onLeave(onCredits())} />}
      </Show>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        class="usage-summary-open"
        onClick={() => props.onLeave(props.onUsage)}
      >
        {t("account.usage.card.open")}
      </Button>
    </Popover.Content>
  );
}

export function UsageSummary(props: UsageSummaryProps) {
  const { t, format } = useText();
  const used = useUsedPercent();
  const [open, setOpen] = createSignal(false);
  let ring: HTMLElement | undefined;
  const rows = createMemo(() => reportingRows(props.usageRows));
  const top = createMemo(() => {
    const limits = rows().flatMap((row): TopLimit[] => {
      const window = mostUsedRingWindow(row);
      if (!window) return [];
      const name = t("account.usage.window.group", { group: row.name, window: window.label });
      return [{ name, remainingPercent: window.remainingPercent, resetsAtLabel: window.resetsAtLabel }];
    });
    for (const row of props.mediaCredits ?? []) {
      const remainingPercent = mediaCreditsRemaining(row);
      if (row.quota === null || remainingPercent === null) continue;
      limits.push({ name: row.name, remainingPercent, resetsAtLabel: null });
    }
    return limits.reduce<TopLimit | undefined>(
      (most, limit) => (most && most.remainingPercent <= limit.remainingPercent ? most : limit),
      undefined,
    );
  });
  const unavailable = () => top() === undefined && rows().length > 0;
  const shown = () =>
    rows().length + (props.customAgentUsage?.length ?? 0) + (props.mediaCredits?.length ?? 0) > 0 ||
    props.onCredits !== undefined;
  const limitText = () => {
    const limit = top();
    if (limit) return t("account.usage.card.limit", { limit: limit.name, used: used(limit.remainingPercent) });
    if (!unavailable()) return undefined;
    return t("account.usage.card.unavailable", { name: format.list(rows().map((row) => row.name)) });
  };
  const resetText = () => {
    const time = top()?.resetsAtLabel;
    return time ? t("account.usage.resetsAt", { time }) : undefined;
  };
  const creditsText = () => {
    if (!props.onCredits) return undefined;
    const balance = props.creditBalance;
    if (balance === undefined) return t("app.rail.credits");
    const values = { count: balance, amount: format.number(balance, { maximumFractionDigits: 2 }) };
    return props.creditAgents === false
      ? t("app.rail.creditsBalanceAgentsOff", values)
      : t("app.rail.creditsBalance", values);
  };
  const usageText = () => {
    const limit = limitText();
    const reset = resetText();
    if (!limit) return t("account.usage.title");
    return reset ? t("account.usage.card.labelReset", { limit, reset }) : t("account.usage.card.label", { limit });
  };
  const label = () => {
    const credits = creditsText();
    return credits ? t("account.usage.card.labelCredits", { usage: usageText(), credits }) : usageText();
  };
  const tooltipDetail = () => (top() ? resetText() : creditsText());
  const leave = (action: () => void) => {
    ring?.focus({ preventScroll: true });
    setOpen(false);
    action();
  };
  return (
    <Show when={shown()}>
      <Popover.Root open={open()} onOpenChange={setOpen} placement="top-start" gutter={8}>
        <MotionTooltip
          placement="top"
          suppressed={open()}
          content={
            <>
              <span class="usage-summary-tooltip-limit">{limitText() ?? t("account.usage.title")}</span>
              <Show when={tooltipDetail()}>
                {(detail) => <span class="usage-summary-tooltip-detail">{detail()}</span>}
              </Show>
            </>
          }
        >
          <Popover.Trigger
            ref={(element: HTMLElement) => {
              ring = element;
            }}
            class="usage-summary-trigger"
            aria-label={label()}
            data-current={props.creditsCurrent ? "" : undefined}
          >
            <UsageRing
              usedPercent={top() && 100 - (top()?.remainingPercent ?? 100)}
              state={limitState(top()?.remainingPercent ?? 100)}
              unavailable={unavailable()}
            />
          </Popover.Trigger>
        </MotionTooltip>
        <Popover.Portal>
          <UsageCard
            summary={props}
            rows={rows()}
            onLeave={leave}
            onUsage={() => {
              if (ring) props.onUsage(ring);
            }}
          />
        </Popover.Portal>
      </Popover.Root>
    </Show>
  );
}
