import type { CentralAuthUser } from "@dani-dex/contracts/ipc";
import {
  ChartArea,
  ChevronRight,
  ChevronUp,
  CircleQuestionMark,
  Coins,
  DropdownMenu,
  LogOut,
  MotionTooltip,
  Settings,
  toast,
  UserAvatar,
} from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import { type TextValue, useText } from "../../text";
import { CreditsExplainerDialog } from "../credits/CreditsExplainerDialog";
import type { HelpMenuProps } from "../updates/HelpMenu";
import { HelpMenuEntries, SendFeedbackEntry } from "../updates/HelpMenuEntries";
import { limitState } from "../usage/usage-limit-view";
import type { PageRailProps } from "./PageRail";
import { RailName } from "./RailName";
import { topUsageLimit, UsageLimitRing } from "./usage-top-limit";
import "./account-row.css";

const DAY_MS = 86_400_000;

export interface AccountMenu {
  account: CentralAuthUser;
  settingsKeys?: string | undefined;
  onSignOut?: (() => Promise<void>) | undefined;
  help: HelpMenuProps;
}

function resetDay(resetsAt: number | null, format: TextValue["format"]): string | undefined {
  if (resetsAt === null) return undefined;
  const time = resetsAt * 1_000;
  const left = time - Date.now();
  if (!Number.isFinite(left) || left <= 0) return undefined;
  if (left < DAY_MS) return format.date(time, { hour: "numeric", minute: "2-digit" });
  return format.date(time, left < 7 * DAY_MS ? { weekday: "short" } : { month: "short", day: "numeric" });
}

function UsageEntry(props: Pick<PageRailProps, "usageRows" | "mediaCredits" | "current"> & { onOpen: () => void }) {
  const { t, format } = useText();
  const top = () => topUsageLimit(props.usageRows, props.mediaCredits ?? [], t);
  return (
    <DropdownMenu.Item
      aria-current={props.current === "usage" ? "page" : undefined}
      onSelectAfterClose={() => props.onOpen()}
    >
      <ChartArea aria-hidden="true" />
      <span>{t("app.rail.usage")}</span>
      <Show when={top()}>
        {(limit) => {
          const percent = () => format.percent((100 - limit().remainingPercent) / 100);
          const day = () => resetDay(limit().resetsAt, format);
          return (
            <span class="ui-menu-trailing account-menu-usage" title={limit().name}>
              <UsageLimitRing
                usedPercent={100 - limit().remainingPercent}
                state={limitState(limit().remainingPercent)}
              />
              <bdi>{day() ? t("account.menu.usageResets", { percent: percent(), time: day() ?? "" }) : percent()}</bdi>
            </span>
          );
        }}
      </Show>
    </DropdownMenu.Item>
  );
}

export function AccountRow(
  props: Pick<
    PageRailProps,
    | "current"
    | "usageRows"
    | "mediaCredits"
    | "onUsage"
    | "onSettings"
    | "settingsNotice"
    | "onCredits"
    | "creditBalance"
  > & { rail: boolean; menu: AccountMenu; helpShown: boolean; explainsCredits: boolean; children: JSX.Element },
) {
  const { t, format, errorMessage } = useText();
  const [open, setOpen] = createSignal(false);
  const [explaining, setExplaining] = createSignal(false);
  const [signingOut, setSigningOut] = createSignal(false);
  const [signOutError, setSignOutError] = createSignal<string | null>(null);
  let row: HTMLElement | undefined;
  let person: HTMLElement | undefined;
  const account = () => props.menu.account;
  const help = () => props.menu.help;
  const name = () =>
    account().name?.trim() || account().email.split("@")[0] || account().email || t("settings.profile.account.title");
  const label = () =>
    props.settingsNotice
      ? t("account.menu.labelNotice", { name: name(), notice: props.settingsNotice })
      : t("account.menu.label", { name: name() });
  const notice = () => (
    <Show when={props.settingsNotice}>
      <span class="window-rail-notice" aria-hidden="true" />
    </Show>
  );
  const explain = () => {
    help().onOpenCreditsExplainer?.();
    setExplaining(true);
  };
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setSignOutError(null);
    if (props.helpShown) help().onOpen?.();
  };
  async function signOut(onSignOut: () => Promise<void>) {
    if (signingOut()) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      await onSignOut();
    } catch (cause) {
      const message = errorMessage(cause, t("account.menu.signOutFailed"));
      setSignOutError(message);
      setSigningOut(false);
      if (!open()) toast.error(message);
    }
  }
  const trigger = () => (
    <DropdownMenu.Trigger
      ref={(element: HTMLElement) => {
        person = element;
      }}
      class={props.rail ? "window-rail-button" : "account-row-person"}
      aria-label={label()}
      aria-current={props.rail && props.current === "settings" ? "page" : undefined}
    >
      <span class="account-row-picture">
        <UserAvatar user={account()} class="account-row-avatar" decorative />
        {notice()}
      </span>
      <Show
        when={props.rail}
        fallback={
          <>
            <span class="account-row-name" dir="auto">
              {name()}
            </span>
            <ChevronUp class="account-row-chevron" aria-hidden="true" />
          </>
        }
      >
        <RailName>{name()}</RailName>
      </Show>
    </DropdownMenu.Trigger>
  );
  return (
    <div
      class={props.rail ? "window-rail-group" : "window-rail-foot-usage account-row"}
      ref={(element) => {
        row = element;
      }}
    >
      <DropdownMenu.Root
        placement={props.rail ? "right-end" : "top-start"}
        gutter={props.rail ? 10 : 6}
        getAnchorRect={(element?: HTMLElement) => (row ?? element)?.getBoundingClientRect()}
        onOpenChange={changeOpen}
      >
        <Show when={props.rail} fallback={trigger()}>
          <MotionTooltip content={label()} placement="right" suppressed={open()}>
            {trigger()}
          </MotionTooltip>
        </Show>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            class={`agent-context-menu account-menu${props.rail ? " account-menu-rail" : ""}`}
            aria-label={t("account.menu.label", { name: name() })}
          >
            <div class="account-menu-head">
              <span class="account-menu-name" dir="auto">
                {name()}
              </span>
              <span class="account-menu-address" dir="ltr">
                {account().email}
              </span>
            </div>
            <DropdownMenu.Separator />
            <DropdownMenu.Item
              aria-current={props.current === "settings" ? "page" : undefined}
              onSelectAfterClose={() => person && props.onSettings(person)}
            >
              <span class="account-menu-icon">
                <Settings aria-hidden="true" />
                {notice()}
              </span>
              <span>{t("app.rail.settings")}</span>
              <Show when={props.menu.settingsKeys}>
                {(keys) => (
                  <span class="ui-menu-trailing">
                    <bdi dir="ltr">{keys()}</bdi>
                  </span>
                )}
              </Show>
            </DropdownMenu.Item>
            <UsageEntry
              usageRows={props.usageRows}
              mediaCredits={props.mediaCredits}
              current={props.current}
              onOpen={() => person && props.onUsage(person)}
            />
            <Show when={props.onCredits}>
              {(onCredits) => (
                <DropdownMenu.Item
                  aria-current={props.current === "credits" ? "page" : undefined}
                  onSelectAfterClose={() => onCredits()()}
                >
                  <Coins aria-hidden="true" />
                  <span>{t("app.rail.credits")}</span>
                  <Show when={props.creditBalance !== undefined}>
                    <span class="ui-menu-trailing">
                      {format.number(props.creditBalance ?? 0, { maximumFractionDigits: 2 })}
                    </span>
                  </Show>
                </DropdownMenu.Item>
              )}
            </Show>
            <DropdownMenu.Separator />
            <Show when={props.helpShown}>
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                  <CircleQuestionMark aria-hidden="true" />
                  <span>{t("app.help.label")}</span>
                  <ChevronRight class="ui-menu-trailing" aria-hidden="true" />
                </DropdownMenu.SubTrigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.SubContent
                    class="ui-action-menu agent-context-menu help-menu account-menu"
                    aria-label={t("app.help.label")}
                  >
                    <HelpMenuEntries help={help()} onExplainCredits={props.explainsCredits ? explain : undefined} />
                  </DropdownMenu.SubContent>
                </DropdownMenu.Portal>
              </DropdownMenu.Sub>
            </Show>
            <SendFeedbackEntry help={help()} />
            <Show when={props.menu.onSignOut}>
              {(onSignOut) => (
                <>
                  <DropdownMenu.Separator />
                  <DropdownMenu.Item
                    closeOnSelect={false}
                    disabled={signingOut()}
                    onSelect={() => void signOut(onSignOut())}
                  >
                    <LogOut aria-hidden="true" />
                    <span>{signingOut() ? t("account.menu.signingOut") : t("account.menu.signOut")}</span>
                  </DropdownMenu.Item>
                </>
              )}
            </Show>
            <Show when={signOutError()}>
              {(message) => (
                <p class="account-menu-error" role="alert">
                  {message()}
                </p>
              )}
            </Show>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {props.children}
      <CreditsExplainerDialog
        open={explaining()}
        onOpenChange={setExplaining}
        onOpenPrices={help().onOpenCreditPrices}
        models={help().creditModels}
      />
    </div>
  );
}
