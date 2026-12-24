import { ProviderLogo, type ProviderLogoVariant } from "@dani-dex/brand";
import { usagePaceRemainingPercent, usageTone } from "@dani-dex/team-client/plan-limits";
import {
  ArrowLeftRight,
  ArrowRight,
  Button,
  CircleQuestionMark,
  Coins,
  MotionTooltip,
  Popover,
  SwitchField,
} from "@dani-dex/ui";
import { ContentExitMotion } from "@dani-dex/ui/menu-motion";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { createScrollFades } from "../../components/createScrollFades";
import { useText } from "../../text";
import {
  type AccountUsageProviderRow,
  type AccountUsageWindowRow,
  accountUsageRowKey,
  formatUsageResetIn,
} from "../account/account-usage-view";
import { CreditsExplainerDialog } from "../credits/CreditsExplainerDialog";
import type { MediaCreditsRailRow, PageRailProps } from "./PageRail";
import "./usage-summary.css";

const RESET_CLOCK_MS = 30_000;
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

type LimitState = "neutral" | "warning" | "critical";

interface TopLimit {
  name: string;
  remainingPercent: number;
  resetsAtLabel: string | null;
}

function limitState(remainingPercent: number): LimitState {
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

function useUsedPercent() {
  const { t, format } = useText();
  return (remainingPercent: number) =>
    t("account.usage.card.used", { percent: format.percent((100 - remainingPercent) / 100) });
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

function LimitLine(props: {
  name: string;
  remainingPercent: number;
  reset?: string | null;
  resetTitle?: string | undefined;
  pacePercent?: number | null;
}) {
  const { t } = useText();
  const used = useUsedPercent();
  return (
    <div class="usage-summary-limit" data-state={limitState(props.remainingPercent)}>
      <span class="usage-summary-limit-name" title={props.name}>
        <bdi>{props.name}</bdi>
      </span>
      <Show when={props.reset}>
        {(reset) => (
          <span class="usage-summary-limit-reset" title={props.resetTitle}>
            <bdi>{reset()}</bdi>
          </span>
        )}
      </Show>
      <strong class="usage-summary-limit-value">
        <bdi>{used(props.remainingPercent)}</bdi>
      </strong>
      <span
        class="usage-summary-bar"
        title={props.pacePercent == null ? undefined : t("account.usage.card.pace")}
        aria-hidden="true"
      >
        <span class="usage-summary-bar-fill" style={{ "inline-size": `${100 - props.remainingPercent}%` }} />
        <Show when={props.pacePercent}>
          {(pace) => <span class="usage-summary-bar-pace" style={{ "inset-inline-start": `${100 - pace()}%` }} />}
        </Show>
      </span>
    </div>
  );
}

function WindowLine(props: { window: AccountUsageWindowRow; now: number }) {
  const text = useText();
  const resetIn = () => {
    const time = formatUsageResetIn(props.window.resetsAt, props.now, text);
    return time && text.t("account.usage.card.resetIn", { time });
  };
  return (
    <LimitLine
      name={props.window.group?.window ?? props.window.label}
      remainingPercent={props.window.remainingPercent}
      reset={resetIn()}
      resetTitle={
        props.window.resetsAtLabel ? text.t("account.usage.resetsAt", { time: props.window.resetsAtLabel }) : undefined
      }
      pacePercent={usagePaceRemainingPercent(props.window.durationMins, props.window.resetsAt, props.now)}
    />
  );
}

function ProviderPart(props: {
  provider: ProviderLogoVariant;
  name: string;
  number?: number | undefined;
  action?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <li class="usage-summary-provider">
      <div class="usage-summary-provider-head">
        <ProviderLogo provider={props.provider} class="usage-summary-provider-logo" />
        <span class="usage-summary-provider-name" title={props.name}>
          <bdi>{props.name}</bdi>
        </span>
        <Show when={props.number}>{(number) => <span class="usage-summary-provider-number">{number()}</span>}</Show>
        {props.action}
      </div>
      {props.children}
    </li>
  );
}

function MediaCreditsPart(props: { row: MediaCreditsRailRow; onOpen: () => void }) {
  const { t, format } = useText();
  return (
    <ProviderPart
      provider={props.row.provider}
      name={props.row.name}
      number={props.row.number}
      action={
        <Button
          type="button"
          variant="ghost"
          size="xs"
          class="usage-summary-link"
          aria-label={t("account.usage.card.openService", { name: props.row.name })}
          onClick={props.onOpen}
        >
          {t("common.open")}
          <ArrowRight aria-hidden="true" />
        </Button>
      }
    >
      <Show
        when={props.row.quota !== null}
        fallback={
          <div class="usage-summary-limit" data-state={props.row.available > 0 ? "neutral" : "critical"}>
            <span class="usage-summary-limit-name">{t("app.rail.mediaCreditsMeta")}</span>
            <strong class="usage-summary-limit-value">{format.number(props.row.available)}</strong>
          </div>
        }
      >
        <LimitLine
          name={t("account.usage.card.teamCredits", {
            credits: format.number(props.row.available),
            quota: format.number(props.row.quota ?? 0),
          })}
          remainingPercent={teamCreditsRemaining(props.row, props.row.quota ?? 0)}
        />
      </Show>
    </ProviderPart>
  );
}

function CreditsPart(props: {
  summary: UsageSummaryProps;
  onBuy: () => void;
  onMove: (() => void) | undefined;
  onExplain: () => void;
}) {
  const { t, format } = useText();
  const exact = (credits: number) => format.number(credits, { maximumFractionDigits: 2 });
  return (
    <section class="usage-summary-credits" aria-label={props.summary.creditWalletName ?? t("billing.credits.yours")}>
      <div class="usage-summary-credits-line">
        <Coins aria-hidden="true" />
        <span class="usage-summary-credits-name">{t("app.rail.credits")}</span>
        <Show when={props.summary.creditBalance !== undefined}>
          <span class="usage-summary-credits-number">{exact(props.summary.creditBalance ?? 0)}</span>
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
      <Show when={props.summary.creditWelcome}>
        {(welcome) => (
          <p class="usage-summary-note">{t("billing.credits.welcomeIncluded", { amount: exact(welcome()) })}</p>
        )}
      </Show>
      <Show when={props.summary.creditAgents !== undefined && props.summary.onCreditAgentsChange}>
        {(onAgentsChange) => (
          <SwitchField
            class="usage-summary-switch"
            size="sm"
            label={t("app.rail.creditsAgents")}
            checked={props.summary.creditAgents === true}
            onChange={(agents: boolean) => onAgentsChange()(agents)}
          />
        )}
      </Show>
      <Show when={props.summary.creditAsk !== undefined && props.summary.onCreditAskChange}>
        {(onAskChange) => (
          <SwitchField
            class="usage-summary-switch"
            size="sm"
            label={t("app.rail.creditsAsk")}
            checked={props.summary.creditAsk === true}
            onChange={(ask: boolean) => onAskChange()(ask)}
          />
        )}
      </Show>
      <div class="usage-summary-credits-links">
        <Show when={props.onMove}>
          {(onMove) => (
            <Button type="button" variant="ghost" size="xs" class="usage-summary-link" onClick={() => onMove()()}>
              <ArrowLeftRight aria-hidden="true" />
              {t("billing.credits.moveTitle")}
            </Button>
          )}
        </Show>
        <Button type="button" variant="ghost" size="xs" class="usage-summary-link" onClick={props.onExplain}>
          <CircleQuestionMark aria-hidden="true" />
          {t("billing.credits.explainer.title")}
        </Button>
      </div>
    </section>
  );
}

function UsageLimitList(props: {
  rows: readonly AccountUsageProviderRow[];
  summary: UsageSummaryProps;
  onMediaCredits: (provider: MediaCreditsRailRow["provider"]) => void;
}) {
  const { t } = useText();
  const agents = () => props.summary.customAgentUsage ?? [];
  const media = () => props.summary.mediaCredits ?? [];
  const [now, setNow] = createSignal(Date.now());
  const clock = window.setInterval(() => setNow(Date.now()), RESET_CLOCK_MS);
  onCleanup(() => window.clearInterval(clock));
  const fades = createScrollFades();
  onCleanup(() => fades.stop());
  const count = () => props.rows.length + agents().length + media().length;
  createEffect(count, () => fades.remeasure());
  return (
    <Show when={count() > 0} fallback={<p class="usage-summary-note">{t("account.usage.empty")}</p>}>
      <ul
        class={["usage-summary-limits", fades.classes()]}
        aria-label={t("account.usage.providers")}
        ref={(element) => fades.bind(element)}
        onScroll={fades.measure}
      >
        <For each={props.rows} keyed={accountUsageRowKey}>
          {(row) => (
            <ProviderPart provider={row().provider} name={row().name}>
              <Show
                when={row().windows.length > 0}
                fallback={<p class="usage-summary-note">{t("account.usage.readFailed")}</p>}
              >
                <For each={row().windows}>
                  {(window, index) => (
                    <>
                      <Show when={window.group?.name !== row().windows[index() - 1]?.group?.name && window.group?.name}>
                        {(group) => (
                          <p class="usage-summary-group">
                            <bdi>{group()}</bdi>
                          </p>
                        )}
                      </Show>
                      <WindowLine window={window} now={now()} />
                    </>
                  )}
                </For>
              </Show>
            </ProviderPart>
          )}
        </For>
        <For each={agents()} keyed={(row) => row.id}>
          {(row) => (
            <ProviderPart provider="acp" name={row().name}>
              <p class="usage-summary-note usage-summary-agent-text" dir="auto">
                {row().text}
              </p>
            </ProviderPart>
          )}
        </For>
        <For each={media()} keyed={(row) => row.key}>
          {(row) => <MediaCreditsPart row={row()} onOpen={() => props.onMediaCredits(row().provider)} />}
        </For>
      </ul>
    </Show>
  );
}

function UsageCard(props: {
  summary: UsageSummaryProps;
  rows: readonly AccountUsageProviderRow[];
  onLeave: (action: () => void) => void;
  onUsage: () => void;
  onExplain: () => void;
}) {
  const { t } = useText();
  let card: HTMLElement | undefined;
  onSettled(() => card?.focus({ preventScroll: true }));
  const moveAction = () => {
    const onMove = props.summary.onCreditMove;
    return onMove && (() => props.onLeave(onMove));
  };
  return (
    <Popover.Content
      ref={(element) => {
        card = element;
      }}
      class="ui-popover-menu-surface usage-summary-card"
    >
      <ContentExitMotion panel={() => card} />
      <header class="usage-summary-head">
        <Popover.Title class="usage-summary-title">{t("account.usage.title")}</Popover.Title>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          class="usage-summary-link"
          onClick={() => props.onLeave(props.onUsage)}
        >
          {t("account.usage.card.open")}
          <ArrowRight aria-hidden="true" />
        </Button>
      </header>
      <UsageLimitList
        rows={props.rows}
        summary={props.summary}
        onMediaCredits={(provider) => props.onLeave(() => props.summary.onMediaCredits?.(provider))}
      />
      <Show when={props.summary.onCredits}>
        {(onCredits) => (
          <CreditsPart
            summary={props.summary}
            onBuy={() => props.onLeave(onCredits())}
            onMove={moveAction()}
            onExplain={() => props.onLeave(props.onExplain)}
          />
        )}
      </Show>
    </Popover.Content>
  );
}

export function UsageSummary(props: UsageSummaryProps) {
  const { t, format } = useText();
  const used = useUsedPercent();
  const [open, setOpen] = createSignal(false);
  const [explaining, setExplaining] = createSignal(false);
  let ring: HTMLElement | undefined;
  const rows = createMemo(() => reportingRows(props.usageRows));
  const top = createMemo(() => {
    const limits: TopLimit[] = rows().flatMap((row) =>
      (row.ringWindows.length > 0 ? row.ringWindows : row.windows).map((window) => ({
        name: t("account.usage.window.group", { group: row.name, window: window.label }),
        remainingPercent: window.remainingPercent,
        resetsAtLabel: window.resetsAtLabel,
      })),
    );
    for (const row of props.mediaCredits ?? []) {
      if (row.quota === null) continue;
      const remainingPercent = teamCreditsRemaining(row, row.quota);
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
  const changeExplaining = (next: boolean) => {
    setExplaining(next);
    if (next) return;
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        if (document.activeElement === document.body) ring?.focus({ preventScroll: true });
      }),
    );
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
            onExplain={() => setExplaining(true)}
          />
        </Popover.Portal>
      </Popover.Root>
      <CreditsExplainerDialog
        open={explaining()}
        onOpenChange={changeExplaining}
        onOpenPrices={props.onCreditPrices}
        models={props.creditModels}
      />
    </Show>
  );
}
