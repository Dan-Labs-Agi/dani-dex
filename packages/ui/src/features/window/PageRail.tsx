import { AppLogo, type AppLogoVariant, ProviderLogo } from "@dani-dex/brand";
import type { CreditMediaModel } from "@dani-dex/contracts/credit-media";
import { usageTone } from "@dani-dex/team-client/plan-limits";
import {
  Bot,
  BriefcaseBusiness,
  Button,
  buttonVariants,
  CalendarClock,
  ChartArea,
  ContextMenu,
  DropdownMenu,
  Ellipsis,
  Eye,
  EyeOff,
  GalleryVerticalEnd,
  ListChecks,
  MotionTooltip,
  Pin,
  PinOff,
  Plug,
  Settings,
  Sparkles,
  Store,
  toast,
  Waypoints,
} from "@dani-dex/ui";
import { AccountUsageWindowList } from "@dani-dex/ui/features/account/AccountUsageDetails";
import type { AccountUsageProviderRow } from "@dani-dex/ui/features/account/account-usage-view";
import { useText } from "@dani-dex/ui/text";
import { Dynamic, type JSX } from "@solidjs/web";
import { createMemo, createSignal, For, onSettled, Show, untrack } from "solid-js";
import { type AccountMenu, AccountRow } from "./AccountRow";
import { RailName } from "./RailName";
import { RailPlace, useRailPlace } from "./rail-place";
import { UsageSummary } from "./UsageSummary";

interface RailMenuItem {
  label: string;
  icon: typeof Bot;
  open: (button: HTMLElement) => void;
}

function RailContextMenu(props: {
  label: string;
  items: readonly RailMenuItem[];
  button: () => HTMLElement | undefined;
}) {
  return (
    <ContextMenu.Portal>
      <ContextMenu.Content class="agent-context-menu" aria-label={props.label}>
        <For each={props.items}>
          {(item) => (
            <ContextMenu.Item
              onSelectAfterClose={() => {
                const button = props.button();
                if (button) item.open(button);
              }}
            >
              <Dynamic component={item.icon} class="agent-context-icon size-4" aria-hidden="true" />
              <span>{item.label}</span>
            </ContextMenu.Item>
          )}
        </For>
      </ContextMenu.Content>
    </ContextMenu.Portal>
  );
}

function RailButton(props: {
  label: string;
  name?: string | undefined;
  card?: () => JSX.Element;
  current?: boolean;
  class?: string;
  menu?: readonly RailMenuItem[] | undefined;
  onClick: (button: HTMLElement) => void;
  onPreload?: (() => void) | undefined;
  children: JSX.Element;
}) {
  const place = useRailPlace();
  const [menuOpen, setMenuOpen] = createSignal(false);
  const content = () => (
    <>
      {props.children}
      <Show when={props.name}>{(name) => <RailName>{name()}</RailName>}</Show>
    </>
  );
  const plain = () => (
    <Button
      variant="ghost"
      type="button"
      class={props.class ? `window-rail-button ${props.class}` : "window-rail-button"}
      aria-label={props.label}
      aria-current={props.current ? "page" : undefined}
      onPointerEnter={() => props.onPreload?.()}
      onFocus={() => props.onPreload?.()}
      onClick={(event) => props.onClick(event.currentTarget)}
    >
      {content()}
    </Button>
  );
  const button = () => (
    <Show when={props.menu} fallback={plain()}>
      {(items) => {
        let element: HTMLElement | undefined;
        return (
          <ContextMenu.Root modal={false} onOpenChange={setMenuOpen}>
            <ContextMenu.Trigger
              as="button"
              type="button"
              ref={(trigger: HTMLElement) => {
                element = trigger;
              }}
              class={`${buttonVariants({ variant: "ghost" })} window-rail-button`}
              aria-label={props.label}
              aria-current={props.current ? "page" : undefined}
              onPointerEnter={() => props.onPreload?.()}
              onFocus={() => props.onPreload?.()}
              onClick={(event: MouseEvent) => {
                if (event.currentTarget instanceof HTMLElement) props.onClick(event.currentTarget);
              }}
            >
              {content()}
            </ContextMenu.Trigger>
            <RailContextMenu label={props.label} items={items()} button={() => element} />
          </ContextMenu.Root>
        );
      }}
    </Show>
  );
  return (
    <Show
      when={props.card}
      fallback={
        <MotionTooltip content={props.label} placement="right" suppressed={menuOpen() || place === "rows"}>
          {button()}
        </MotionTooltip>
      }
    >
      {(card) => (
        <MotionTooltip
          content={card()()}
          class="ui-popover-menu-surface account-usage-popover window-rail-usage-card"
          placement="right-end"
          openDelay={250}
          closeDelay={75}
        >
          {button()}
        </MotionTooltip>
      )}
    </Show>
  );
}

const RAIL_MIN_FREE = 12;

export interface CustomAgentUsageRailRow {
  id: string;
  name: string;
  text: string;
}

export interface MediaCreditsRailRow {
  key: string;
  provider: "sunra" | "higgsfield";
  name: string;
  available: number;
  quota: number | null;
  number?: number | undefined;
}

function mediaCreditsPercent(row: MediaCreditsRailRow): number {
  const quota = row.quota ?? 0;
  return quota > 0 ? Math.min(100, Math.round((row.available / quota) * 100)) : 0;
}

function mediaCreditsTone(row: MediaCreditsRailRow) {
  if (row.quota !== null) return usageTone(mediaCreditsPercent(row));
  return row.available > 0 ? "neutral" : "critical";
}

export function MediaCreditsButton(props: { row: MediaCreditsRailRow; onOpen: (button: HTMLElement) => void }) {
  const { t, format } = useText();
  const percent = () => mediaCreditsPercent(props.row);
  const label = () => {
    const credits = format.number(props.row.available);
    const quota = props.row.quota;
    return quota !== null
      ? t("app.rail.mediaCreditsQuota", { name: props.row.name, credits, quota: format.number(quota) })
      : t("app.rail.mediaCredits", { name: props.row.name, credits });
  };
  return (
    <RailButton
      label={label()}
      card={() => (
        <ul class="account-usage-providers" aria-label={props.row.name}>
          <li class="account-usage-provider">
            <ProviderLogo provider={props.row.provider} class="account-usage-provider-logo" />
            <Show
              when={props.row.quota !== null}
              fallback={
                <>
                  <span class="account-usage-provider-copy">
                    <strong class="account-usage-provider-name">{props.row.name}</strong>
                    <span class="account-usage-provider-meta">{t("app.rail.mediaCreditsMeta")}</span>
                  </span>
                  <strong class="account-usage-provider-remaining">{format.number(props.row.available)}</strong>
                </>
              }
            >
              <strong class="account-usage-provider-name">{props.row.name}</strong>
              <AccountUsageWindowList
                windows={[
                  {
                    label: t("app.rail.mediaCreditsWindow", {
                      credits: format.number(props.row.available),
                      quota: format.number(props.row.quota ?? 0),
                    }),
                    remainingPercent: percent(),
                    tone: usageTone(percent()),
                    durationMins: null,
                    resetsAt: null,
                    resetsAtLabel: null,
                  },
                ]}
                now={Date.now()}
              />
            </Show>
          </li>
        </ul>
      )}
      class="window-rail-credits"
      onClick={props.onOpen}
    >
      <ProviderLogo provider={props.row.provider} class="window-rail-credits-logo" />
      <span class="window-rail-credits-count" data-usage-tone={mediaCreditsTone(props.row)} aria-hidden="true">
        {format.compact(props.row.available)}
      </span>
      <Show when={props.row.number}>
        {(number) => (
          <span class="window-rail-credits-badge" aria-hidden="true">
            {number()}
          </span>
        )}
      </Show>
    </RailButton>
  );
}

export type PageRailPage =
  | "agents"
  | "workflows"
  | "tasks"
  | "schedule"
  | "usage"
  | "library"
  | "providers"
  | "crm"
  | "marketplace"
  | "credits"
  | "settings";

export const PAGE_RAIL_PINNABLE_PAGES = [
  "workflows",
  "tasks",
  "schedule",
  "usage",
  "library",
  "providers",
  "crm",
] as const satisfies readonly PageRailPage[];
export type PageRailPinnablePage = (typeof PAGE_RAIL_PINNABLE_PAGES)[number];

export const PAGE_RAIL_HIDEABLE_ITEMS = ["credits", "marketplace", "help"] as const;
export type PageRailHideableItem = (typeof PAGE_RAIL_HIDEABLE_ITEMS)[number];

export interface PageRailProps {
  hidden: boolean;
  names?: boolean | undefined;
  current: PageRailPage | null;
  pinned: readonly PageRailPinnablePage[];
  onPinChange: (page: PageRailPinnablePage, pinned: boolean) => void;
  usageRows: readonly AccountUsageProviderRow[];
  customAgentUsage?: readonly CustomAgentUsageRailRow[] | undefined;
  mediaCredits?: readonly MediaCreditsRailRow[] | undefined;
  onMediaCredits?: ((provider: MediaCreditsRailRow["provider"]) => void) | undefined;
  onAgents: () => void;
  onWorkflows?: (() => void) | undefined;
  onPreloadWorkflows?: (() => void) | undefined;
  onTasks?: ((button: HTMLElement) => void) | undefined;
  onSchedule?: ((button: HTMLElement) => void) | undefined;
  onUsage: (button: HTMLElement) => void;
  onLibrary?: ((button: HTMLElement) => void) | undefined;
  onProviders?: ((button: HTMLElement) => void) | undefined;
  onCrm?: ((button: HTMLElement) => void) | undefined;
  onCrmConnectors?: ((button: HTMLElement) => void) | undefined;
  onMarketplace?: (() => void) | undefined;
  onCredits?: (() => void) | undefined;
  creditBalance?: number | undefined;
  creditWelcome?: number | null | undefined;
  creditAgents?: boolean | undefined;
  onCreditAgentsChange?: ((agents: boolean) => void) | undefined;
  creditAsk?: boolean | undefined;
  onCreditAskChange?: ((ask: boolean) => void) | undefined;
  creditWalletName?: string | null | undefined;
  onCreditMove?: (() => void) | undefined;
  onCreditPrices?: (() => void) | undefined;
  creditModels?: readonly CreditMediaModel[] | undefined;
  hiddenItems?: readonly PageRailHideableItem[] | undefined;
  onHiddenChange?: ((item: PageRailHideableItem, hidden: boolean) => void) | undefined;
  onSettings: (button: HTMLElement) => void;
  settingsNotice?: string | undefined;
  help: JSX.Element;
  accountMenu?: AccountMenu | undefined;
  server?: JSX.Element;
  logo?: { variant: AppLogoVariant; href?: string | undefined } | undefined;
  children?: ((parts: PageRailParts) => JSX.Element) | undefined;
}

export interface PageRailParts {
  pages: () => JSX.Element;
  foot: () => JSX.Element;
  notice: () => string | undefined;
}

interface RailPage {
  id: PageRailPinnablePage;
  label: string;
  icon: typeof Bot;
  open: (button: HTMLElement) => void;
  preload?: (() => void) | undefined;
  menu?: readonly RailMenuItem[] | undefined;
}

function RailMoreMenu(props: {
  pages: readonly RailPage[];
  current: PageRailPage | null;
  pinned: readonly PageRailPinnablePage[];
  onPinChange: (page: PageRailPinnablePage, pinned: boolean) => void;
}) {
  const { t } = useText();
  const place = useRailPlace();
  const [open, setOpen] = createSignal(false);
  let trigger: HTMLElement | undefined;
  let anchor: DOMRect | undefined;
  const changeOpen = (next: boolean) => {
    anchor = next ? trigger?.getBoundingClientRect() : undefined;
    setOpen(next);
  };
  const pinned = (page: PageRailPinnablePage) => props.pinned.includes(page);
  const currentInMenu = () => props.pages.some((page) => page.id === props.current && !pinned(page.id));
  return (
    <DropdownMenu.Root
      placement="right-start"
      gutter={10}
      onOpenChange={changeOpen}
      getAnchorRect={(element?: HTMLElement) => anchor ?? element?.getBoundingClientRect()}
    >
      <MotionTooltip content={t("app.rail.more")} suppressed={open() || place === "rows"}>
        <DropdownMenu.Trigger
          ref={(element: HTMLElement) => {
            trigger = element;
          }}
          class="window-rail-button"
          aria-label={t("app.rail.more")}
          aria-current={currentInMenu() ? "page" : undefined}
        >
          <Ellipsis aria-hidden="true" />
          <RailName>{t("app.rail.more")}</RailName>
        </DropdownMenu.Trigger>
      </MotionTooltip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content class="agent-context-menu window-rail-more-menu" aria-label={t("app.rail.more")}>
          <For each={props.pages} keyed={(page) => page.id}>
            {(page) => (
              <div role="none" class="window-rail-more-row" data-pinned={pinned(page().id) ? "" : undefined}>
                <DropdownMenu.Item
                  onPointerEnter={() => page().preload?.()}
                  onFocus={() => page().preload?.()}
                  onSelectAfterClose={() => trigger && page().open(trigger)}
                >
                  <Dynamic component={page().icon} class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{page().label}</span>
                </DropdownMenu.Item>
                <DropdownMenu.CheckboxItem
                  class="window-rail-more-pin"
                  closeOnSelect={false}
                  checked={pinned(page().id)}
                  onChange={(checked: boolean) => props.onPinChange(page().id, checked)}
                  aria-label={t("app.rail.pinPage", { name: page().label })}
                >
                  <Pin class="agent-context-icon size-4" aria-hidden="true" />
                </DropdownMenu.CheckboxItem>
              </div>
            )}
          </For>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function RailItemsMenu(props: {
  items: readonly { id: PageRailHideableItem; label: string }[];
  hidden: (item: PageRailHideableItem) => boolean;
  onHiddenChange: (item: PageRailHideableItem, hidden: boolean) => void;
}) {
  const { t } = useText();
  const hide = (item: { id: PageRailHideableItem; label: string }) => {
    props.onHiddenChange(item.id, true);
    toast(t("app.rail.itemHidden", { name: item.label }), {
      description: t("app.rail.itemHiddenHint"),
      action: { label: t("menu.undo"), onClick: () => props.onHiddenChange(item.id, false) },
    });
  };
  return (
    <ContextMenu.Portal>
      <ContextMenu.Content class="agent-context-menu" aria-label={t("app.rail.label")}>
        <For each={props.items} keyed={(item) => item.id}>
          {(item) => (
            <Show
              when={props.hidden(item().id)}
              fallback={
                <ContextMenu.Item onSelectAfterClose={() => hide(item())}>
                  <EyeOff class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("app.rail.hideItem", { name: item().label })}</span>
                </ContextMenu.Item>
              }
            >
              <ContextMenu.Item onSelectAfterClose={() => props.onHiddenChange(item().id, false)}>
                <Eye class="agent-context-icon size-4" aria-hidden="true" />
                <span>{t("app.rail.showItem", { name: item().label })}</span>
              </ContextMenu.Item>
            </Show>
          )}
        </For>
      </ContextMenu.Content>
    </ContextMenu.Portal>
  );
}

function RailLogo(props: { variant: AppLogoVariant; href: string | undefined }) {
  const { t } = useText();
  return (
    <div class="window-rail-logo">
      <Show when={props.href} fallback={<AppLogo variant={props.variant} />}>
        {(href) => (
          <MotionTooltip content={t("app.rail.website")}>
            <a
              class="window-rail-logo-link"
              href={href()}
              target="_blank"
              rel="noopener"
              aria-label={t("app.rail.website")}
            >
              <AppLogo variant={props.variant} />
            </a>
          </MotionTooltip>
        )}
      </Show>
    </div>
  );
}

export function PageRail(props: PageRailProps) {
  const { t } = useText();
  const ownPlaces = untrack(() => props.children);
  const [namesFit, setNamesFit] = createSignal(true);
  let rail: HTMLElement | undefined;
  let pageGroup: HTMLElement | undefined;
  let railEnd: HTMLElement | undefined;
  let endGroup: HTMLElement | undefined;
  onSettled(() => {
    if (!rail || !pageGroup || !railEnd || !endGroup) return;
    const [nav, pagesBox, endBox, end] = [rail, pageGroup, railEnd, endGroup];
    const measure = () => {
      if (nav.hidden) return;
      const { paddingBlockEnd } = getComputedStyle(nav);
      const free = () =>
        nav.getBoundingClientRect().bottom -
        Number.parseFloat(paddingBlockEnd) -
        pagesBox.getBoundingClientRect().bottom -
        endBox.offsetHeight;
      nav.toggleAttribute("data-names", props.names === true);
      const fit = free() >= RAIL_MIN_FREE;
      if (!fit) nav.removeAttribute("data-names");
      setNamesFit(fit);
    };
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    for (const element of [nav, pagesBox, endBox, end]) observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });
  const pages = createMemo((): RailPage[] => {
    const list: RailPage[] = [];
    const { onWorkflows, onTasks, onSchedule } = props;
    if (onWorkflows) {
      list.push({
        id: "workflows",
        label: t("app.rail.workflows"),
        icon: Waypoints,
        open: () => onWorkflows(),
        preload: props.onPreloadWorkflows,
      });
    }
    if (onTasks) {
      list.push({ id: "tasks", label: t("app.rail.tasks"), icon: ListChecks, open: onTasks });
    }
    if (onSchedule) {
      list.push({
        id: "schedule",
        label: t("app.rail.schedule"),
        icon: CalendarClock,
        open: onSchedule,
      });
    }
    if (!ownPlaces) list.push({ id: "usage", label: t("app.rail.usage"), icon: ChartArea, open: props.onUsage });
    const onLibrary = props.onLibrary;
    if (onLibrary) {
      list.push({ id: "library", label: t("app.rail.library"), icon: GalleryVerticalEnd, open: onLibrary });
    }
    const onProviders = props.onProviders;
    if (onProviders) {
      list.push({ id: "providers", label: t("app.rail.providers"), icon: Sparkles, open: onProviders });
    }
    const onCrm = props.onCrm;
    if (onCrm) {
      const onConnectors = props.onCrmConnectors;
      list.push({
        id: "crm",
        label: t("app.rail.crm"),
        icon: BriefcaseBusiness,
        open: onCrm,
        menu: onConnectors && [{ label: t("crm.connectors.title"), icon: Plug, open: onConnectors }],
      });
    }
    return list;
  });
  const shown = (item: PageRailHideableItem) => !props.hiddenItems?.includes(item);
  const hideableItems = () => [
    ...(props.onCredits ? [{ id: "credits" as const, label: t("app.rail.credits") }] : []),
    ...(props.onMarketplace ? [{ id: "marketplace" as const, label: t("app.rail.marketplace") }] : []),
    { id: "help" as const, label: t("app.help.label") },
  ];
  const pinnedPages = () => {
    const pinned = pages().filter((page) => props.pinned.includes(page.id));
    return ownPlaces ? pinned.sort((a, b) => Number(b.id === "tasks") - Number(a.id === "tasks")) : pinned;
  };
  const pageButtons = () => (
    <>
      <For each={pinnedPages()} keyed={(page) => page.id}>
        {(page) => (
          <RailButton
            label={page().label}
            name={page().label}
            current={props.current === page().id}
            menu={[
              ...(page().menu ?? []),
              { label: t("sidebar.unpin"), icon: PinOff, open: () => props.onPinChange(page().id, false) },
            ]}
            onClick={page().open}
            onPreload={page().preload}
          >
            <Dynamic component={page().icon} aria-hidden="true" />
          </RailButton>
        )}
      </For>
      <RailMoreMenu pages={pages()} current={props.current} pinned={props.pinned} onPinChange={props.onPinChange} />
    </>
  );
  const shownCredits = () => (shown("credits") ? props.onCredits : undefined);
  const usageSummary = () => (
    <UsageSummary {...props} onCredits={shownCredits()} creditsCurrent={props.current === "credits"} />
  );
  const marketplaceButton = () => (
    <Show when={shown("marketplace") && props.onMarketplace}>
      {(onMarketplace) => (
        <RailButton
          label={t("app.rail.marketplace")}
          name={t("app.rail.marketplace")}
          current={props.current === "marketplace"}
          onClick={() => onMarketplace()()}
        >
          <Store aria-hidden="true" />
        </RailButton>
      )}
    </Show>
  );
  const helpAndSettings = () => (
    <>
      <Show when={shown("help")}>{props.help}</Show>
      <RailButton
        label={
          props.settingsNotice ? t("app.rail.settingsNotice", { notice: props.settingsNotice }) : t("app.rail.settings")
        }
        name={t("app.rail.settings")}
        current={props.current === "settings"}
        onClick={props.onSettings}
      >
        <Settings aria-hidden="true" />
        <Show when={props.settingsNotice}>
          <span class="window-rail-notice" aria-hidden="true" />
        </Show>
      </RailButton>
    </>
  );
  const itemsMenu = () => (
    <Show when={props.onHiddenChange}>
      {(onHiddenChange) => (
        <RailItemsMenu
          items={hideableItems()}
          hidden={(item) => !shown(item)}
          onHiddenChange={(item, hidden) => onHiddenChange()(item, hidden)}
        />
      )}
    </Show>
  );
  if (ownPlaces)
    return ownPlaces({
      pages: () => (
        <RailPlace value="rows">
          <ContextMenu.Root modal={false}>
            <ContextMenu.Trigger
              as="nav"
              class="window-rail-rows"
              aria-label={t("app.rail.label")}
              disabled={!props.onHiddenChange}
            >
              {marketplaceButton()}
              {pageButtons()}
            </ContextMenu.Trigger>
            {itemsMenu()}
          </ContextMenu.Root>
        </RailPlace>
      ),
      foot: () => (
        <ContextMenu.Root modal={false}>
          <ContextMenu.Trigger class="window-rail-foot account-foot" disabled={!props.onHiddenChange}>
            <Show when={props.accountMenu}>
              {(menu) => (
                <AccountRow
                  menu={menu()}
                  helpShown={shown("help")}
                  current={props.current}
                  usageRows={props.usageRows}
                  mediaCredits={props.mediaCredits}
                  onUsage={props.onUsage}
                  onSettings={props.onSettings}
                  settingsNotice={props.settingsNotice}
                  onCredits={shownCredits()}
                  creditBalance={props.creditBalance}
                >
                  {usageSummary()}
                </AccountRow>
              )}
            </Show>
          </ContextMenu.Trigger>
          {itemsMenu()}
        </ContextMenu.Root>
      ),
      notice: () => props.settingsNotice,
    });
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger
        as="nav"
        class="window-rail"
        aria-label={t("app.rail.label")}
        hidden={props.hidden}
        data-names={props.names && namesFit() ? "" : undefined}
        disabled={!props.onHiddenChange}
        ref={(element: HTMLElement) => {
          rail = element;
        }}
      >
        <Show when={props.logo}>{(logo) => <RailLogo variant={logo().variant} href={logo().href} />}</Show>
        <div
          class="window-rail-group"
          ref={(element) => {
            pageGroup = element;
          }}
        >
          <RailButton
            label={t("app.rail.agents")}
            name={t("app.rail.agents")}
            current={props.current === "agents"}
            onClick={props.onAgents}
          >
            <Bot aria-hidden="true" />
          </RailButton>
          {pageButtons()}
        </div>
        <div
          class="window-rail-end"
          ref={(element) => {
            railEnd = element;
          }}
        >
          <div
            class="window-rail-group"
            ref={(element) => {
              endGroup = element;
            }}
          >
            <div class="window-rail-usage">{usageSummary()}</div>
            {marketplaceButton()}
            {helpAndSettings()}
          </div>
          <div class="window-rail-server-slot">{props.server}</div>
        </div>
      </ContextMenu.Trigger>
      {itemsMenu()}
    </ContextMenu.Root>
  );
}
