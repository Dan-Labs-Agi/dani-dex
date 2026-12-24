import { ProviderLogo, type ProviderLogoVariant } from "@dani-dex/brand";
import { usagePaceRemainingPercent } from "@dani-dex/team-client/plan-limits";
import { ArrowLeftRight, ArrowRight, Button, CircleQuestionMark, Coins, SwitchField } from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { returnFocus } from "../../components/return-focus";
import { useText } from "../../text";
import { type AccountUsageWindowRow, accountUsageRowKey } from "../account/account-usage-view";
import { CreditsExplainerDialog } from "../credits/CreditsExplainerDialog";
import type { MediaCreditsRailRow, PageRailProps } from "../window/PageRail";
import {
  limitState,
  mediaCreditsRemaining,
  reportingRows,
  usageResetInText,
  usageResetsAtText,
} from "./usage-limit-view";
import "./usage-limits.css";

const RESET_CLOCK_MS = 30_000;

export type UsageCreditsProps = Pick<
  PageRailProps,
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
>;

export type UsageLimitsProps = UsageCreditsProps &
  Pick<PageRailProps, "usageRows" | "customAgentUsage" | "mediaCredits" | "onMediaCredits">;

export function createResetClock(): () => number {
  const [now, setNow] = createSignal(Date.now());
  const clock = window.setInterval(() => setNow(Date.now()), RESET_CLOCK_MS);
  onCleanup(() => window.clearInterval(clock));
  return now;
}

export function useUsedPercent(): (remainingPercent: number) => string {
  const { t, format } = useText();
  return (remainingPercent) =>
    t("account.usage.card.used", { percent: format.percent((100 - remainingPercent) / 100) });
}

export function UsageBar(props: { remainingPercent: number; pacePercent?: number | null }) {
  const { t } = useText();
  return (
    <span
      class="usage-limits-bar"
      data-state={limitState(props.remainingPercent)}
      title={props.pacePercent == null ? undefined : t("account.usage.card.pace")}
      aria-hidden="true"
    >
      <span class="usage-limits-bar-fill" style={{ "inline-size": `${100 - props.remainingPercent}%` }} />
      <Show when={props.pacePercent}>
        {(pace) => <span class="usage-limits-bar-pace" style={{ "inset-inline-start": `${100 - pace()}%` }} />}
      </Show>
    </span>
  );
}

function LimitLine(props: {
  name: string;
  remainingPercent: number;
  reset?: string | null;
  resetTitle?: string | undefined;
  pacePercent?: number | null;
}) {
  const used = useUsedPercent();
  return (
    <div class="usage-limits-line">
      <span class="usage-limits-name" title={props.name}>
        <bdi>{props.name}</bdi>
      </span>
      <Show when={props.reset}>
        {(reset) => (
          <span class="usage-limits-reset" title={props.resetTitle}>
            <bdi>{reset()}</bdi>
          </span>
        )}
      </Show>
      <strong class="usage-limits-value" data-state={limitState(props.remainingPercent)}>
        <bdi>{used(props.remainingPercent)}</bdi>
      </strong>
      <UsageBar remainingPercent={props.remainingPercent} pacePercent={props.pacePercent ?? null} />
    </div>
  );
}

function WindowLine(props: { window: AccountUsageWindowRow; now: number }) {
  const text = useText();
  return (
    <LimitLine
      name={props.window.group?.window ?? props.window.label}
      remainingPercent={props.window.remainingPercent}
      reset={usageResetInText(props.window, props.now, text)}
      resetTitle={usageResetsAtText(props.window, text)}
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
    <li class="usage-limits-provider">
      <div class="usage-limits-provider-head">
        <ProviderLogo provider={props.provider} class="usage-limits-provider-logo" />
        <span class="usage-limits-provider-name" title={props.name}>
          <bdi>{props.name}</bdi>
        </span>
        <Show when={props.number}>{(number) => <span class="usage-limits-provider-number">{number()}</span>}</Show>
        {props.action}
      </div>
      {props.children}
    </li>
  );
}

function MediaCreditsPart(props: { row: MediaCreditsRailRow; onOpen: (() => void) | undefined }) {
  const { t, format } = useText();
  return (
    <ProviderPart
      provider={props.row.provider}
      name={props.row.name}
      number={props.row.number}
      action={
        <Show when={props.onOpen}>
          {(onOpen) => (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              class="usage-limits-link"
              aria-label={t("account.usage.card.openService", { name: props.row.name })}
              onClick={() => onOpen()()}
            >
              {t("common.open")}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </Show>
      }
    >
      <Show
        when={props.row.quota !== null}
        fallback={
          <div class="usage-limits-line">
            <span class="usage-limits-name">{t("app.rail.mediaCreditsMeta")}</span>
            <strong class="usage-limits-value" data-state={limitState(mediaCreditsRemaining(props.row) ?? 100)}>
              {format.number(props.row.available)}
            </strong>
          </div>
        }
      >
        <LimitLine
          name={t("account.usage.card.teamCredits", {
            credits: format.number(props.row.available),
            quota: format.number(props.row.quota ?? 0),
          })}
          remainingPercent={mediaCreditsRemaining(props.row) ?? 100}
        />
      </Show>
    </ProviderPart>
  );
}

function CreditsPart(props: { credits: UsageCreditsProps; onBuy: () => void }) {
  const { t, format } = useText();
  const [explaining, setExplaining] = createSignal(false);
  let explain: HTMLElement | undefined;
  const exact = (credits: number) => format.number(credits, { maximumFractionDigits: 2 });
  const wallet = () => props.credits.creditWalletName ?? t("billing.credits.yours");
  const changeExplaining = (next: boolean) => {
    setExplaining(next);
    if (!next) returnFocus(explain);
  };
  return (
    <section class="usage-limits" aria-label={wallet()} data-settings-row="app.rail.credits">
      <h3 tabindex={-1}>{t("app.rail.credits")}</h3>
      <div class="usage-credits">
        <div class="usage-credits-group">
          <div class="usage-credits-line">
            <Coins aria-hidden="true" />
            <span class="usage-credits-name" title={wallet()}>
              <bdi>{wallet()}</bdi>
            </span>
            <Show when={props.credits.creditBalance !== undefined}>
              <span class="usage-credits-number">{exact(props.credits.creditBalance ?? 0)}</span>
            </Show>
            <Button type="button" variant="secondary" size="xs" onClick={props.onBuy}>
              {t("app.rail.creditsBuy")}
            </Button>
          </div>
          <Show when={props.credits.creditWelcome}>
            {(welcome) => (
              <p class="usage-limits-note">{t("billing.credits.welcomeIncluded", { amount: exact(welcome()) })}</p>
            )}
          </Show>
        </div>
        <Show when={props.credits.onCreditAgentsChange || props.credits.onCreditAskChange}>
          <div class="usage-credits-group">
            <Show when={props.credits.creditAgents !== undefined && props.credits.onCreditAgentsChange}>
              {(onAgentsChange) => (
                <SwitchField
                  class="usage-credits-switch"
                  size="sm"
                  label={t("app.rail.creditsAgents")}
                  checked={props.credits.creditAgents === true}
                  onChange={(agents: boolean) => onAgentsChange()(agents)}
                />
              )}
            </Show>
            <Show when={props.credits.creditAsk !== undefined && props.credits.onCreditAskChange}>
              {(onAskChange) => (
                <SwitchField
                  class="usage-credits-switch"
                  size="sm"
                  label={t("app.rail.creditsAsk")}
                  checked={props.credits.creditAsk === true}
                  onChange={(ask: boolean) => onAskChange()(ask)}
                />
              )}
            </Show>
          </div>
        </Show>
        <div class="usage-credits-links">
          <Show when={props.credits.onCreditMove}>
            {(onMove) => (
              <Button type="button" variant="ghost" size="xs" class="usage-limits-link" onClick={() => onMove()()}>
                <ArrowLeftRight aria-hidden="true" />
                {t("billing.credits.moveTitle")}
              </Button>
            )}
          </Show>
          <Button
            ref={(element: HTMLButtonElement) => {
              explain = element;
            }}
            type="button"
            variant="ghost"
            size="xs"
            class="usage-limits-link"
            onClick={() => setExplaining(true)}
          >
            <CircleQuestionMark aria-hidden="true" />
            {t("billing.credits.explainer.title")}
          </Button>
        </div>
      </div>
      <CreditsExplainerDialog
        open={explaining()}
        onOpenChange={changeExplaining}
        onOpenPrices={props.credits.onCreditPrices}
        models={props.credits.creditModels}
      />
    </section>
  );
}

export function UsageLimits(props: UsageLimitsProps) {
  const { t } = useText();
  const now = createResetClock();
  const rows = createMemo(() => reportingRows(props.usageRows));
  const agents = () => props.customAgentUsage ?? [];
  const media = () => props.mediaCredits ?? [];
  const openService = (provider: MediaCreditsRailRow["provider"]) => {
    const onMediaCredits = props.onMediaCredits;
    return onMediaCredits && (() => onMediaCredits(provider));
  };
  return (
    <>
      <Show when={rows().length + agents().length + media().length > 0}>
        <section class="usage-limits" aria-label={t("usage.limits.title")} data-settings-row="usage.limits.title">
          <h3 tabindex={-1}>{t("usage.limits.title")}</h3>
          <ul class="usage-limits-list" aria-label={t("account.usage.providers")}>
            <For each={rows()} keyed={accountUsageRowKey}>
              {(row) => (
                <ProviderPart provider={row().provider} name={row().name}>
                  <Show
                    when={row().windows.length > 0}
                    fallback={<p class="usage-limits-note">{t("account.usage.readFailed")}</p>}
                  >
                    <For each={row().windows}>
                      {(window, index) => (
                        <>
                          <Show
                            when={window.group?.name !== row().windows[index() - 1]?.group?.name && window.group?.name}
                          >
                            {(group) => (
                              <p class="usage-limits-group">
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
                  <p class="usage-limits-note usage-limits-agent-text" dir="auto">
                    {row().text}
                  </p>
                </ProviderPart>
              )}
            </For>
            <For each={media()} keyed={(row) => row.key}>
              {(row) => <MediaCreditsPart row={row()} onOpen={openService(row().provider)} />}
            </For>
          </ul>
        </section>
      </Show>
      <Show when={props.onCredits}>{(onCredits) => <CreditsPart credits={props} onBuy={() => onCredits()()} />}</Show>
    </>
  );
}
