import { endpointBrand, endpointMonogram, ProviderLogo } from "@dani-dex/brand";
import type {
  AccountUsage,
  AccountUsageWindow,
  AgentModelId,
  AgentProviderId,
  AgentReasoningEffort,
  AgentStatus,
  ClientAgentModelOption,
  CustomAgentSummary,
  CustomProviderSummary,
  ForeignProviderId,
  ProviderRuntimeStatus,
} from "@dani-dex/contracts/ipc";
import {
  DEFAULT_PROVIDER_ACCOUNT_ID,
  isCustomProviderHarness,
  isReasoningEffort,
  providerDisplayName,
} from "@dani-dex/contracts/ipc";
import type { AppTextKey, AppTranslate } from "@dani-dex/i18n";
import { planLimitWindowKind, spentUsageWindow, usageTone } from "@dani-dex/team-client/plan-limits";
import {
  Badge,
  Button,
  Input,
  KeyRound,
  Layers,
  Listbox,
  Lock,
  Plus,
  Popover,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SlidersHorizontal,
  Tabs,
  Text,
  Tooltip,
  Zap,
} from "@dani-dex/ui";
import { ContentExitMotion } from "@dani-dex/ui/menu-motion";
import { cx } from "@dani-dex/ui/utils";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from "solid-js";
import { formatUsageReset, usageWindowLabel } from "../features/account/account-usage-view";
import { endpointNeedsApiKey } from "../features/provider-updates/provider-update";
import { currentText, useText } from "../text";
import { createScrollFades } from "./createScrollFades";
import { ProviderPickerPanel } from "./ProviderPickerPanel";
import { findModelOption, isApiKeyAccount, providerAccountName } from "./provider-accounts";
import {
  friendlyModelId,
  groupPickerModels,
  type PickerModel,
  type PickerModelGroup,
  pickerModels,
  splitServiceName,
} from "./provider-model-options";
import {
  CUSTOM_RAIL,
  createProviderModelRails,
  displaySafe,
  ENDPOINT_KEY,
  endpointOfKey,
  endpointOfModel,
  FREE_PROXY_ENDPOINT,
  GROUP_KEY,
  isProxyEndpoint,
  RAIL_PROVIDERS,
  type RailId,
  type RailKey,
  railDefaultModel,
  railName,
  railOf,
  wireProvider,
} from "./provider-model-rails";
import { SwapLabel, type SwapMotion } from "./SwapLabel";

interface ProviderModelPickerProps {
  provider: AgentProviderId;
  value: AgentModelId;
  modelOptions: ClientAgentModelOption[];
  agentStatus: AgentStatus;
  variant?: "pill" | "field";
  placement?: "bottom-end" | "top-end" | undefined;
  /** Distance between the trigger and the panel. The composer widens it so the menu clears the composer. */
  gutter?: number | undefined;
  /** Whether the panel may flip to the opposite side when it does not fit. The composer keeps it above, where a
      flip would put it back on top of the composer and its notices. */
  flip?: boolean | undefined;
  ariaLabel?: string;
  label?: string;
  icon?: JSX.Element;
  reasoningEffort?: AgentReasoningEffort | undefined;
  onReasoningEffortChange?: ((effort: AgentReasoningEffort) => void) | undefined;
  fastMode?: boolean | undefined;
  ultrafast?: boolean | undefined;
  onFastModeChange?: ((fastMode: boolean, ultrafast: boolean) => void) | undefined;
  disabled?: boolean | undefined;
  disabledReason?: string;
  runtimeStatuses?: Partial<Record<AgentProviderId, ProviderRuntimeStatus>> | undefined;
  onDownloadProvider?: ((provider: AgentProviderId) => void | Promise<void>) | undefined;
  onCancelProviderDownload?: ((provider: AgentProviderId) => void | Promise<void>) | undefined;
  onConnectProvider?: ((provider: AgentProviderId) => void | Promise<void>) | undefined;
  canConnectProvider?: ((provider: AgentProviderId) => boolean) | undefined;
  customProviders?: readonly CustomProviderSummary[] | undefined;
  customAgents?: readonly CustomAgentSummary[] | undefined;
  onAddCustomProvider?: ((trigger: HTMLElement) => void) | undefined;
  onManageProviders?: ((trigger: HTMLElement) => void) | undefined;
  accountChoice?: boolean;
  providerAccountId?: string | null | undefined;
  accountUsage?: AccountUsage | null | undefined;
  workspaceOnly?: boolean | undefined;
  foreignProvider?: ForeignProviderId | undefined;
  onChange: (
    model: AgentModelId,
    provider: AgentProviderId,
    accountId?: string | null,
    reasoningEffort?: AgentReasoningEffort,
  ) => void;
}

const RAIL_TOOLTIP = {
  placement: "left",
  gutter: 8,
  openDelay: 150,
  closeDelay: 0,
  skipDelayDuration: 300,
} as const;

const MAX_TIMER_DELAY_MS = 2_147_483_647;

function resetTime(window: AccountUsageWindow | undefined): number {
  return window?.resetsAt ?? Number.POSITIVE_INFINITY;
}

const RUNTIME_ACTION_LABEL = {
  Cancel: "common.cancel",
  Connect: "provider.action.connect",
  Retry: "common.retry",
  Download: "common.download",
} as const satisfies Record<string, AppTextKey>;

export const REASONING_LABEL = {
  none: "provider.effort.none",
  minimal: "provider.effort.minimal",
  low: "provider.effort.low",
  medium: "provider.effort.medium",
  high: "provider.effort.high",
  xhigh: "provider.effort.xhigh",
  max: "provider.effort.max",
  ultra: "provider.effort.ultra",
} as const satisfies Record<AgentReasoningEffort, AppTextKey>;

const TRIGGER_SWAP: SwapMotion = {
  distance: 6,
  blur: 6,
  enter: { duration: 320, easing: "cubic-bezier(0.33, 1, 0.68, 1)" },
  leave: { duration: 180, easing: "ease" },
};

export function ProviderModelPicker(props: ProviderModelPickerProps) {
  const text = useText();
  const { t, format } = text;
  const [open, setOpen] = createSignal(false);
  const [search, setSearch] = createSignal("");
  let trigger: HTMLButtonElement | undefined;
  const providerButtons = new Map<RailKey, HTMLButtonElement>();
  let root: HTMLDivElement | undefined;
  let popover: HTMLElement | undefined;

  const {
    activeKey,
    activeProvider,
    activeRouteKey,
    chosenAccount,
    currentAccount,
    endpointName,
    endpointStatus,
    endpointsRead,
    endpointsWaiting,
    entryAccount,
    entryModelOptions,
    entryName,
    entryStatus,
    entryUsable,
    flatRowOption,
    inProxyGroup,
    modelAvailable,
    modelKeys,
    panelName,
    proxyEntryName,
    proxyRouteOfValue,
    railAccounts,
    railHeadingSummary,
    railKeys,
    railModelOptions,
    railPool,
    railSummary,
  } = createProviderModelRails(props, text);
  const modelOption = (provider: string, id: string) =>
    findModelOption(props.modelOptions, props.agentStatus?.providers, provider, id);
  const selectedModel = createMemo(() => modelOption(props.provider, props.value));
  const selectedFixed = createMemo(() => fixedModelSettings(selectedModel()));
  const [railProvider, setRailProvider] = createSignal<RailKey>(untrack(activeKey));
  let shownProvider = untrack(activeProvider);

  const KeyMark = (markProps: { railKey: RailKey; rail: RailId; large?: boolean }) => {
    // An endpoint key never falls back to the Custom sliders glyph: it gets its own brand or a monogram of its name.
    const id = () => endpointOfKey(markProps.railKey);
    return (
      <Show when={id()} fallback={<ProviderMark provider={markProps.rail} large={markProps.large} />}>
        {(endpointId) => (
          <Show
            when={!isProxyEndpoint(endpointId())}
            fallback={<ProviderMark provider="dani" large={markProps.large} />}
          >
            <EndpointMark
              endpoint={
                props.customProviders?.find((candidate) => candidate.id === endpointId()) ?? {
                  id: endpointId(),
                  name: endpointName(endpointId()),
                  baseUrl: "",
                  hasApiKey: false,
                  models: [],
                }
              }
              large={markProps.large}
            />
          </Show>
        )}
      </Show>
    );
  };
  const [openedKeys, setOpenedKeys] = createSignal<readonly RailKey[]>([]);
  const visibleKeys = createMemo<RailKey[]>(
    () => {
      const listed = open() ? openedKeys() : [];
      const usable = railKeys().filter(
        (key) => inProxyGroup(key) || RAIL_PROVIDERS.includes(railOf(key)) || entryUsable(key) || listed.includes(key),
      );
      return usable.length ? usable : railKeys();
    },
    { equals: (previous, next) => previous.length === next.length && previous.every((key, i) => key === next[i]) },
  );
  const workspaceOnlyBlockedProviders = createMemo(
    () =>
      new Set<string>(
        props.workspaceOnly
          ? props.modelOptions.filter((option) => option.workspaceOnlyUnavailable).map((option) => option.provider)
          : [],
      ),
  );
  const workspaceOnlyBlocked = (model: PickerModel): boolean => workspaceOnlyBlockedProviders().has(model.provider);
  const [now, setNow] = createSignal(Date.now());
  const spentWindow = (rail: RailId, accountId: string | null, model: string): AccountUsageWindow | undefined => {
    if (rail === CUSTOM_RAIL) return undefined;
    const spent = spentUsageWindow(
      props.accountUsage?.limits,
      rail,
      accountId ?? DEFAULT_PROVIDER_ACCOUNT_ID,
      model,
      now(),
    );
    return spent?.covers && !spent.onCredits ? spent.window : undefined;
  };
  const entrySpentWindows = (key: RailKey): (AccountUsageWindow | undefined)[] => {
    const rail = railOf(key);
    if (rail === CUSTOM_RAIL || !props.accountUsage) return [];
    const accountId = key === rail ? (railPool(rail)?.inUse ?? null) : key.slice(rail.length + 1);
    return entryModelOptions(key).map((model) => spentWindow(rail, accountId, model.id));
  };
  const entrySpentWindow = (key: RailKey): AccountUsageWindow | undefined => {
    const windows = entrySpentWindows(key);
    let first: AccountUsageWindow | undefined;
    for (const window of windows) {
      if (!window) return undefined;
      if (!first || resetTime(window) < resetTime(first)) first = window;
    }
    return first;
  };
  const spentChipText = (window: AccountUsageWindow): string => {
    const limit =
      planLimitWindowKind(window.windowDurationMins).kind === "limit"
        ? t("provider.picker.usageLimit")
        : t("provider.picker.usageLimitWindow", { window: usageWindowLabel(window.windowDurationMins, text) });
    const time = formatUsageReset(window.resetsAt, text);
    return time ? t("provider.picker.usageLimitResets", { limit, time }) : limit;
  };
  const spentLabel = (name: string, window: AccountUsageWindow | undefined): string => {
    if (!window) return name;
    const time = formatUsageReset(window.resetsAt, text);
    return time
      ? t("provider.picker.usageLimitResetsLabel", { name, time })
      : t("provider.picker.usageLimitLabel", { name });
  };
  createEffect(
    () => {
      if (!open()) return null;
      const next = Math.min(...visibleKeys().flatMap((key) => entrySpentWindows(key).map(resetTime)));
      return Number.isFinite(next) ? next : null;
    },
    (resetsAt) => {
      if (resetsAt === null) return;
      const delay = Math.min(MAX_TIMER_DELAY_MS, Math.max(0, resetsAt * 1_000 - Date.now()));
      const timer = window.setTimeout(() => setNow(Date.now()), delay);
      return () => window.clearTimeout(timer);
    },
  );

  createEffect(
    () => ({ key: activeKey(), open: open(), visible: visibleKeys(), rail: railProvider() }),
    ({ key, open, visible, rail }) => {
      if (!open || !visible.includes(rail)) setRailProvider(visible.includes(key) ? key : (visible[0] ?? CUSTOM_RAIL));
    },
  );

  onSettled(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (
        !open() ||
        (target instanceof Node && (root?.contains(target) || popover?.contains(target))) ||
        (target instanceof Element && target.closest(".provider-model-effort-content"))
      ) {
        return;
      }
      setOpen(false);
    };
    window.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => window.removeEventListener("pointerdown", closeOnOutsidePointer);
  });

  createEffect(
    () => Boolean(props.disabled && open()),
    (mustClose) => {
      if (mustClose) setOpen(false);
    },
  );

  const [queuedEffort, setQueuedEffort] = createSignal<
    { key: RailKey; effort: AgentReasoningEffort } | { key: RailKey; variant: string }
  >();

  function setPickerOpen(next: boolean): void {
    if (props.disabled) return;
    if (next) {
      setNow(Date.now());
      setOpenedKeys(untrack(() => railKeys().filter(entryUsable)));
      const key = activeKey();
      const openOn = inProxyGroup(key) && visibleKeys().includes(GROUP_KEY) ? GROUP_KEY : key;
      setRailProvider(visibleKeys().includes(openOn) ? openOn : (visibleKeys()[0] ?? CUSTOM_RAIL));
      setSearch("");
      setQueuedEffort(undefined);
    }
    setOpen(next);
  }

  function selectModel(option: PickerModel, accountId: string | null, key: RailKey): void {
    const isRoute = isProxyEndpoint(endpointOfModel(option.id));
    if (props.disabled || (!isRoute && !modelAvailable(option)) || workspaceOnlyBlocked(option)) return;
    if (!showsReasoningEffort() && !option.variants.length) setOpen(false);
    const queued = queuedEffort();
    setQueuedEffort(undefined);
    const account = chosenAccount(option.provider, accountId);
    if (queued?.key !== key) {
      props.onChange(option.id, option.provider, account);
      return;
    }
    if ("variant" in queued) {
      const variantId = queued.variant ? `${option.id}/${queued.variant}` : option.id;
      const variant = option.variants.find((variant) => variant.id === variantId);
      props.onChange(variant?.id ?? option.id, option.provider, account);
      return;
    }
    const effort = modelOption(option.provider, option.id)?.supportedReasoningEfforts.includes(queued.effort)
      ? queued.effort
      : undefined;
    props.onChange(option.id, option.provider, account, effort);
  }

  function selectDaniModel(): void {
    if (modelKeys().length > 0) selectRailProvider(GROUP_KEY);
  }

  function selectRailProvider(provider: RailKey): void {
    setRailProvider(provider);
    setSearch("");
  }

  const foreignProviderName = () => {
    const foreign = props.foreignProvider;
    if (foreign === undefined) return undefined;
    const hostLabel = props.agentStatus.providers?.find((status) => {
      const id: string = status.id;
      return id === foreign;
    })?.displayName;
    return providerDisplayName(foreign, hostLabel);
  };
  const foreignModelName = () =>
    props.modelOptions.find((model) => model.provider === props.foreignProvider && model.id === props.value)?.name;
  const isFreeAutoValue = (): boolean => proxyRouteOfValue() !== null;
  const triggerRailName = (): string =>
    isFreeAutoValue()
      ? t("provider.picker.groupModel")
      : activeProvider() === CUSTOM_RAIL && endpointOfKey(activeKey())
        ? entryName(activeKey())
        : railName(activeProvider(), t);
  const triggerModelName = () => {
    const route = proxyRouteOfValue();
    const endpoint = endpointOfModel(props.value);
    if (route) return proxyEntryName(route);
    const name = props.foreignProvider === undefined ? selectedModel()?.name : foreignModelName();
    const shown = name
      ? displayModelName(name, props.value)
      : friendlyModelId(props.value, t("provider.picker.freeProxy"));
    return displaySafe(shown, endpoint ? entryName(`${ENDPOINT_KEY}${endpoint}`) : t("provider.picker.freeProxy"));
  };
  const field = () => props.variant === "field";
  const showsReasoningEffort = () => props.reasoningEffort !== undefined && props.onReasoningEffortChange !== undefined;
  const selectedHasVariants = createMemo(
    () =>
      props.provider === "opencode" &&
      pickerModels(railModelOptions(activeProvider())).some(
        (model) =>
          model.variants.length > 0 &&
          (model.id === props.value || model.variants.some((variant) => variant.id === props.value)),
      ),
  );
  const triggerEffort = () => {
    const effort = props.reasoningEffort;
    if (props.foreignProvider !== undefined || selectedHasVariants()) return;
    const fixed = selectedFixed();
    if (fixed?.effort) return reasoningLabel(fixed.effort, t);
    if (fixed || !showsReasoningEffort() || !effort) return;
    const model = selectedModel();
    if (!model?.supportedReasoningEfforts.includes(effort) || model.reasoningEffortConfigurable === false) return;
    return reasoningLabel(effort, t);
  };
  const triggerAccount = () => {
    if (props.foreignProvider !== undefined) return null;
    const accounts = railAccounts(props.provider);
    if (!accounts.length || (railPool(props.provider) && currentAccount() === null)) return null;
    return providerAccountName(t, accounts, currentAccount() ?? DEFAULT_PROVIDER_ACCOUNT_ID);
  };
  const savedSpeed = (): Speed =>
    props.fastMode !== true ? "standard" : props.ultrafast === true ? "ultrafast" : "fast";
  const speed = (): Speed => {
    const model = selectedModel();
    const saved = savedSpeed();
    if (saved === "standard" || !model?.fastServiceTier) return "standard";
    return saved === "ultrafast" && model.ultrafastServiceTier ? "ultrafast" : "fast";
  };
  const triggerSpeed = (): Speed => {
    if (props.foreignProvider !== undefined) return "standard";
    if (selectedFixed()?.fast === true) return "fast";
    return props.onFastModeChange ? speed() : "standard";
  };
  const triggerSpeedName = () => {
    const value = triggerSpeed();
    return value === "standard" ? null : speedName(value, t);
  };
  const triggerShownName = () => {
    const fullName = triggerModelName();
    const model = splitServiceName(props.provider, fullName).name;
    const name = !field() && model.trim() ? model : fullName;
    // The trigger names the model, never the provider: a stored name that leads with the rail is trimmed either way.
    const rail = triggerRailName();
    const withoutRail = name.startsWith(`${rail} · `) ? name.slice(rail.length + 3) : name;
    const prefix = `${rail} `;
    return !field() && triggerAccount() && withoutRail.startsWith(prefix)
      ? withoutRail.slice(prefix.length) || withoutRail
      : withoutRail;
  };
  const triggerPool = () =>
    props.foreignProvider === undefined && railPool(props.provider) !== null && currentAccount() === null;
  const triggerSummary = () =>
    [
      triggerModelName(),
      triggerEffort(),
      triggerSpeedName(),
      triggerAccount(),
      triggerPool() ? t("provider.account.poolChip") : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div
      ref={(element) => (root = element)}
      class={["provider-model-picker", { "provider-model-picker-field": field() }]}
    >
      <Popover.Root
        open={open()}
        onOpenChange={setPickerOpen}
        placement={props.placement ?? "bottom-end"}
        gutter={props.gutter ?? 8}
        flip={props.flip ?? true}
        sameWidth={field()}
      >
        <Popover.Trigger
          ref={trigger}
          type="button"
          class={["provider-model-trigger", { "provider-model-trigger-field": field() }]}
          aria-label={`${props.ariaLabel ?? t("provider.picker.agentModel")}: ${triggerSummary()}`}
          disabled={props.disabled || props.foreignProvider !== undefined}
          title={
            foreignProviderName() !== undefined
              ? t("provider.picker.updateToUse", { name: foreignProviderName() ?? "" })
              : props.disabled
                ? props.disabledReason
                : `${triggerRailName()} · ${triggerSummary()}`
          }
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            setPickerOpen(true);
          }}
        >
          <Show when={field() && props.icon}>{props.icon}</Show>
          <Show when={field()}>
            <span class="provider-model-field-label">{props.label ?? t("provider.picker.model")}</span>
          </Show>
          <span class="provider-model-trigger-value">
            <For each={[activeProvider()]} keyed={(provider) => provider}>
              {(provider) => {
                const entering = untrack(provider) !== shownProvider;
                shownProvider = untrack(provider);
                return (
                  <span class="provider-model-trigger-mark" data-entering={entering ? "" : undefined}>
                    <Show
                      when={props.foreignProvider === undefined}
                      fallback={<ProviderLogo provider="unknown" class="provider-model-mark" />}
                    >
                      <KeyMark railKey={activeKey()} rail={provider()} />
                    </Show>
                  </span>
                );
              }}
            </For>
            <SwapLabel class="provider-model-trigger-name" text={triggerShownName()} motion={TRIGGER_SWAP} />
            <Show when={triggerEffort()}>
              {(effort) => (
                <span class="provider-model-trigger-effort">
                  <SwapLabel text={effort()} motion={TRIGGER_SWAP} />
                </span>
              )}
            </Show>
            <Show when={triggerSpeedName()}>
              {(name) => (
                <span class="provider-model-trigger-effort provider-model-trigger-fast">
                  <Zap aria-hidden="true" />
                  <SwapLabel text={name()} motion={TRIGGER_SWAP} />
                </span>
              )}
            </Show>
            <Show when={triggerAccount()}>
              {(account) => (
                <span class="provider-model-trigger-effort provider-model-trigger-account">
                  <SwapLabel text={account()} motion={TRIGGER_SWAP} />
                </span>
              )}
            </Show>
            <Show when={triggerPool()}>
              <span class="provider-model-trigger-effort provider-model-trigger-fast">
                <Layers aria-hidden="true" />
                {t("provider.account.poolChip")}
              </span>
            </Show>
          </span>
          <ChevronDownIcon />
        </Popover.Trigger>

        <ProviderPickerPanel
          portaled={props.placement === "top-end"}
          ref={(element) => (popover = element)}
          class="provider-model-popover"
          aria-hidden={open() ? undefined : "true"}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            setOpen(false);
          }}
        >
          <ContentExitMotion panel={() => popover} />
          <Popover.Title class="sr-only">{t("provider.picker.title")}</Popover.Title>
          <Tabs.Root
            value={railProvider()}
            onChange={(value) => {
              const provider = visibleKeys().find((candidate) => candidate === value);
              if (provider) selectRailProvider(provider);
            }}
            orientation="vertical"
            activationMode="automatic"
            class="provider-model-layout"
          >
            <div class="provider-model-rail">
              <Tabs.List class="provider-model-rail-tabs" aria-label={t("provider.picker.providers")}>
                <Show when={modelKeys().length > 0}>
                  <Tooltip.Root {...RAIL_TOOLTIP}>
                    <Tooltip.Trigger as="div" class="provider-model-rail-tooltip-trigger">
                      <Tabs.Trigger
                        ref={(element) => providerButtons.set(GROUP_KEY, element)}
                        value={GROUP_KEY}
                        class={[
                          "provider-model-rail-button",
                          { "provider-model-rail-button-selected": inProxyGroup(railProvider()) },
                        ]}
                        aria-label={t("provider.picker.groupModel")}
                        onClick={() => selectDaniModel()}
                      >
                        <ProviderMark provider="dani" large />
                      </Tabs.Trigger>
                    </Tooltip.Trigger>
                    <Tooltip.Portal>
                      <Tooltip.Content class="provider-model-rail-tooltip">
                        <strong>{t("provider.picker.groupModel")}</strong>
                      </Tooltip.Content>
                    </Tooltip.Portal>
                  </Tooltip.Root>
                </Show>
                <For each={visibleKeys().filter((candidate) => !inProxyGroup(candidate))}>
                  {(key) => {
                    const provider = railOf(key);
                    const account = () => entryAccount(key);
                    const status = () => entryStatus(key);
                    const name = () => entryName(key);
                    return (
                      <Tooltip.Root {...RAIL_TOOLTIP}>
                        <Tooltip.Trigger as="div" class="provider-model-rail-tooltip-trigger">
                          <Tabs.Trigger
                            ref={(element) => providerButtons.set(key, element)}
                            value={key}
                            class={[
                              "provider-model-rail-button",
                              {
                                "provider-model-rail-button-selected": railProvider() === key,
                                "provider-model-rail-button-unavailable": status().state !== "available",
                              },
                            ]}
                            data-state={status().state}
                            aria-label={spentLabel(
                              `${name()}: ${railSummary(key, status())}`,
                              status().state === "available" ? entrySpentWindow(key) : undefined,
                            )}
                            onClick={(event) => {
                              const target = event.currentTarget;
                              selectRailProvider(key);
                              queueMicrotask(() => target.focus({ preventScroll: true }));
                            }}
                            onKeyDown={(event) => {
                              const delta =
                                event.key === "ArrowDown" || event.key === "ArrowRight"
                                  ? 1
                                  : event.key === "ArrowUp" || event.key === "ArrowLeft"
                                    ? -1
                                    : 0;
                              if (!delta) return;
                              const providers = visibleKeys();
                              const current = providers.indexOf(key);
                              const next = providers[(current + delta + providers.length) % providers.length];
                              if (next) providerButtons.get(next)?.focus();
                            }}
                          >
                            <KeyMark railKey={key} rail={provider} large />
                            <Show when={account()}>
                              {(entry) => (
                                <span class="provider-model-rail-account" aria-hidden="true">
                                  <Show when={isApiKeyAccount(entry().account.id)} fallback={entry().number}>
                                    <KeyRound />
                                  </Show>
                                </span>
                              )}
                            </Show>
                            <Show when={key === provider && railPool(provider)}>
                              <span class="provider-model-rail-account" aria-hidden="true">
                                <Layers />
                              </span>
                            </Show>
                          </Tabs.Trigger>
                        </Tooltip.Trigger>
                        <Tooltip.Portal>
                          <Tooltip.Content class="provider-model-rail-tooltip">
                            <strong>{name()}</strong>
                          </Tooltip.Content>
                        </Tooltip.Portal>
                      </Tooltip.Root>
                    );
                  }}
                </For>
              </Tabs.List>
              <Show when={props.onManageProviders}>
                {(manageProviders) => (
                  <Tooltip.Root {...RAIL_TOOLTIP}>
                    <Tooltip.Trigger as="div" class="provider-model-rail-tooltip-trigger">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        class="provider-model-rail-button provider-model-rail-add"
                        aria-label={t("provider.picker.addProvider")}
                        onClick={() => {
                          trigger?.focus({ preventScroll: true });
                          setOpen(false);
                          if (trigger) manageProviders()(trigger);
                        }}
                      >
                        <Plus />
                      </Button>
                    </Tooltip.Trigger>
                    <Tooltip.Portal>
                      <Tooltip.Content class="provider-model-rail-tooltip">
                        <strong>{t("provider.picker.addProvider")}</strong>
                      </Tooltip.Content>
                    </Tooltip.Portal>
                  </Tooltip.Root>
                )}
              </Show>
            </div>

            <For each={visibleKeys()}>
              {(tabKey) => {
                // The group tab paints once; everything inside it works on the route the current value points at.
                const key = inProxyGroup(tabKey)
                  ? (activeRouteKey() ?? `${ENDPOINT_KEY}${FREE_PROXY_ENDPOINT}`)
                  : tabKey;
                const provider = railOf(key);
                const account = () => entryAccount(key);
                const accountId = () => {
                  const id = account()?.account.id;
                  return id && id !== DEFAULT_PROVIDER_ACCOUNT_ID ? id : null;
                };
                const status = () => entryStatus(key);
                const models = createMemo(() => entryModelOptions(key));
                // Endpoint models have their own entries, so a harness rail never points to Custom.
                const endpointModelsElsewhere = () => false;
                const [showOlder, setShowOlder] = createSignal(false);
                const olderExpanded = () => (showOlder() ? "true" : "false");
                const selected = createMemo(() =>
                  accountId() !== currentAccount()
                    ? undefined
                    : models().find(
                        (model) =>
                          model.provider === props.provider &&
                          (model.id === props.value || model.variants.some((variant) => variant.id === props.value)),
                      ),
                );
                const selectedKey = () => {
                  const model = selected();
                  return model ? pickerModelKey(model) : props.value;
                };
                const searching = () => search().trim() !== "";
                const older = createMemo(() =>
                  models().filter(
                    (model) => (model.listing === "older" || model.listing === "kept") && model !== selected(),
                  ),
                );
                const main = createMemo(() =>
                  models().filter(
                    (model) => (model.listing !== "older" && model.listing !== "kept") || model === selected(),
                  ),
                );
                const folds = () => !searching() && older().length > 0 && main().length > 0;
                const groups = createMemo(() => groupPickerModels(folds() ? main() : models(), search()));
                const olderGroups = createMemo(() => (folds() && showOlder() ? groupPickerModels(older(), "") : []));
                const ownsSelection = () =>
                  provider === CUSTOM_RAIL
                    ? selected()?.provider === props.provider
                    : provider === props.provider &&
                      accountId() === currentAccount() &&
                      (!isCustomProviderHarness(props.provider) || Boolean(selected()));
                function modelList(list: { label: string; groups: PickerModelGroup[] }): JSX.Element {
                  return (
                    <Listbox.Root<PickerModel, PickerModelGroup>
                      class="provider-model-list"
                      aria-label={list.label}
                      options={list.groups}
                      optionGroupChildren="models"
                      renderSection={(section) => (
                        <Show when={section.rawValue.name}>
                          <Listbox.Section class="provider-model-group">{section.rawValue.name}</Listbox.Section>
                        </Show>
                      )}
                      optionValue={pickerModelKey}
                      optionTextValue={(model) => displayModelName(model.name, model.id)}
                      optionDisabled={(model) => !modelEnabled(model)}
                      value={[selectedKey()]}
                      selectionMode="single"
                      disallowEmptySelection
                      shouldFocusWrap
                      renderItem={(item) => {
                        const model = item.rawValue;
                        const isSelected = () => selectedKey() === pickerModelKey(model);
                        const settings = () =>
                          fixedModelSettingsText(fixedModelSettings(modelOption(model.provider, model.id)), t);
                        const label = () =>
                          [displayModelName(model.name, model.id), settings()].filter(Boolean).join(", ");
                        return (
                          <Listbox.Item
                            as="button"
                            item={item}
                            type="button"
                            class={["provider-model-option", { "provider-model-option-selected": isSelected() }]}
                            aria-label={spentLabel(
                              model.id === railDefaultModel(provider)
                                ? t("provider.picker.defaultModelLabel", { name: label() })
                                : label(),
                              spentWindow(provider, accountId(), model.id),
                            )}
                            disabled={!modelEnabled(model)}
                            onClick={() => {
                              if (!isSelected()) selectModel(model, accountId(), key);
                            }}
                          >
                            <span class="provider-model-option-name">
                              <span>{displayModelName(model.name, model.id)}</span>
                              <Show when={settings()}>
                                {(text) => <span class="provider-model-option-settings">{text()}</span>}
                              </Show>
                              <Show when={model.free}>
                                <small>{t("provider.model.free")}</small>
                              </Show>
                              <Show when={model.listing === "new"}>
                                <small>{t("provider.model.new")}</small>
                              </Show>
                              <Show when={model.id === railDefaultModel(provider)}>
                                <small>{t("provider.model.default")}</small>
                              </Show>
                            </span>
                            <Show when={isSelected()}>
                              <CheckIcon />
                            </Show>
                          </Listbox.Item>
                        );
                      }}
                    />
                  );
                }
                const fades = createScrollFades();
                onSettled(() => fades.stop);
                createEffect(
                  () => ({ groups: groups(), older: olderGroups(), active: railProvider(), open: open() }),
                  () => fades.remeasure(),
                );
                // A Dani Model route is usable on its own: it does not wait on the provider listing anything.
                const available = () => inProxyGroup(key) || status().state === "available";
                const modelEnabled = (model: PickerModel) =>
                  modelAvailable(model) && (accountId() === null || available()) && !workspaceOnlyBlocked(model);
                const effortLocked = () => !available();
                const headingSpent = createMemo(() => (available() ? entrySpentWindow(key) : undefined));
                const usageWindows = createMemo(() => {
                  const windows = new Map<string, AccountUsageWindow>();
                  for (const window of entrySpentWindows(key)) {
                    if (!window) continue;
                    windows.set(`${window.windowDurationMins}:${window.resetsAt ?? ""}`, window);
                  }
                  return [...windows.values()].sort((left, right) => resetTime(left) - resetTime(right));
                });
                const pickerModelOption = (model: PickerModel | undefined) =>
                  model && modelOption(model.provider, model.id);
                const effortModel = createMemo(() => {
                  if (ownsSelection()) return selected();
                  const list = main().filter(modelEnabled);
                  return list.find((model) => model.id === railDefaultModel(provider)) ?? list[0];
                });
                const effortOption = () => (ownsSelection() ? selectedModel() : pickerModelOption(effortModel()));
                const effortLimit = () => {
                  const option = effortOption();
                  if (option?.provider !== "claude" || effortModel()?.variants.length) return;
                  const efforts = option.supportedReasoningEfforts;
                  return efforts.includes("low") && !efforts.includes("high") ? efforts.at(-1) : undefined;
                };
                const effortOptions = createMemo<EffortChoice[]>(
                  () => {
                    const variants = effortModel()?.variants ?? [];
                    if (variants.length) return variants;
                    const option = effortOption();
                    if (
                      !showsReasoningEffort() ||
                      !option ||
                      option.reasoningEffortConfigurable === false ||
                      fixedModelSettings(option)
                    )
                      return [];
                    const limit = effortLimit();
                    const locked = limit ? CLAUDE_EFFORT_LEVELS.slice(CLAUDE_EFFORT_LEVELS.indexOf(limit) + 1) : [];
                    return [
                      ...option.supportedReasoningEfforts.map((effort) => ({
                        id: effort,
                        name: reasoningLabel(effort, t),
                      })),
                      ...locked.map((effort) => ({ id: effort, name: reasoningLabel(effort, t), locked: true })),
                    ];
                  },
                  {
                    equals: (previous, next) =>
                      previous.length === next.length &&
                      previous.every(
                        (option, i) =>
                          option.id === next[i]?.id &&
                          option.name === next[i]?.name &&
                          option.locked === next[i]?.locked,
                      ),
                  },
                );
                const effortValue = () => {
                  const model = effortModel();
                  const queued = queuedEffort();
                  if (model?.variants.length) {
                    if (ownsSelection()) return props.value;
                    if (queued?.key !== key || !("variant" in queued)) return model.id;
                    return queued.variant ? `${model.id}/${queued.variant}` : model.id;
                  }
                  if (ownsSelection()) return props.reasoningEffort;
                  if (queued?.key === key && "effort" in queued) return queued.effort;
                  const option = effortOption();
                  const current = props.reasoningEffort;
                  return current && option?.supportedReasoningEfforts.includes(current)
                    ? current
                    : option?.defaultReasoningEffort;
                };
                function chooseEffort(id: string): void {
                  if (props.disabled || effortLocked() || id === effortValue()) return;
                  const model = effortModel();
                  if (model?.variants.length) {
                    if (ownsSelection()) props.onChange(id, model.provider, chosenAccount(model.provider, accountId()));
                    else setQueuedEffort({ key, variant: id === model.id ? "" : id.slice(model.id.length + 1) });
                    return;
                  }
                  const effort = effortOption()?.supportedReasoningEfforts.find((effort) => effort === id);
                  if (!effort) return;
                  if (ownsSelection()) props.onReasoningEffortChange?.(effort);
                  else setQueuedEffort({ key, effort });
                }
                const runtime = () => {
                  const value = props.runtimeStatuses?.[status().id];
                  if (
                    value?.phase === "not-downloaded" &&
                    (status().state === "available" || status().state === "sign-in-required")
                  ) {
                    return { ...value, phase: "ready" as const, version: status().version };
                  }
                  return value;
                };
                const runtimeAction = () => {
                  if (runtime()?.phase === "downloading") return "Cancel" as const;
                  if (available() || status().connectionState === "connecting") return undefined;
                  if (accountId()) return undefined;
                  if (runtime()?.phase === "ready") return "Connect" as const;
                  if (runtime()?.phase === "download-error") return "Retry" as const;
                  if (runtime()?.phase === "not-downloaded") return "Download" as const;
                  if (status().state === "sign-in-required" || status().state === "error") {
                    return props.onConnectProvider && (props.canConnectProvider?.(status().id) ?? true)
                      ? ("Connect" as const)
                      : undefined;
                  }
                  return undefined;
                };
                const [connectError, setConnectError] = createSignal<string | null>(null);
                const runtimeMessage = () => {
                  const runtimeStatus = runtime();
                  if (runtimeStatus?.phase === "downloading") {
                    return t("provider.picker.downloading", {
                      percent: format.percent(Math.round(runtimeStatus.progress ?? 0) / 100),
                    });
                  }
                  if (runtimeStatus?.phase === "finishing") return t("provider.status.settingUp");
                  if (status().connectionState === "connecting")
                    return status().signInPending === false
                      ? t("provider.status.connecting")
                      : t("provider.connecting.browserHint");
                  const failed = connectError();
                  if (failed) return failed;
                  const message = runtimeStatus?.message ?? status().message;
                  return message
                    ? text.sourceText(message)
                    : t("provider.picker.unavailable", { name: railName(provider, t) });
                };
                return (
                  <Tabs.Content
                    value={tabKey}
                    class="provider-model-panel"
                    aria-label={t("provider.picker.models", { name: panelName(tabKey) })}
                  >
                    <div class="provider-model-heading">
                      <div
                        class={[
                          "provider-model-heading-text",
                          { "provider-model-heading-limited": Boolean(headingSpent()) },
                        ]}
                      >
                        <strong>{panelName(key)}</strong>
                        <Show when={headingSpent()}>
                          {(window) => (
                            <Badge as="small" variant="destructive-light" class="provider-model-limit">
                              {spentChipText(window())}
                            </Badge>
                          )}
                        </Show>
                        <span>
                          {account() && status().state === "available"
                            ? (account()?.account.email ?? railHeadingSummary(key, status()))
                            : railHeadingSummary(key, status())}
                        </span>
                      </div>
                      <Show
                        when={
                          !inProxyGroup(key) &&
                          provider === CUSTOM_RAIL &&
                          !props.onManageProviders &&
                          props.onAddCustomProvider
                        }
                      >
                        <Button
                          type="button"
                          size="xs"
                          variant="default"
                          onClick={() => {
                            setOpen(false);
                            if (trigger) props.onAddCustomProvider?.(trigger);
                          }}
                        >
                          <Plus />
                          {t("provider.picker.addProvider")}
                        </Button>
                      </Show>
                    </div>
                    <Show when={inProxyGroup(key)}>
                      <fieldset
                        class="provider-model-fixed"
                        aria-label={t("provider.picker.models", { name: t("provider.picker.groupModel") })}
                      >
                        <For each={modelKeys()}>
                          {(rowKey) => (
                            <Button
                              type="button"
                              variant="ghost"
                              class="provider-model-fixed-row"
                              aria-pressed={rowKey === key ? "true" : "false"}
                              disabled={props.disabled || !flatRowOption(rowKey)}
                              onClick={() => {
                                const choice = flatRowOption(rowKey);
                                if (choice) selectModel(choice, null, rowKey);
                              }}
                            >
                              <span class="provider-model-fixed-name">{entryName(rowKey)}</span>
                            </Button>
                          )}
                        </For>
                      </fieldset>
                    </Show>
                    <Show when={usageWindows().length > 0}>
                      <section class="provider-model-usage" aria-label={t("account.usage.title")}>
                        <strong>{t("account.usage.title")}</strong>
                        <For each={usageWindows()}>
                          {(window) => (
                            <div
                              class="provider-model-usage-window"
                              data-usage-tone={usageTone(100 - window.usedPercent)}
                            >
                              <span>{usageWindowLabel(window.windowDurationMins, text)}</span>
                              <b>{format.percent((100 - window.usedPercent) / 100)}</b>
                              <small>{formatUsageReset(window.resetsAt, text)}</small>
                            </div>
                          )}
                        </For>
                      </section>
                    </Show>
                    <Show when={!available()}>
                      <div class="provider-model-empty" role="status">
                        <span>{runtimeMessage()}</span>
                        <Show when={runtime()?.phase === "downloading"}>
                          <Progress
                            value={runtime()?.progress ?? 0}
                            aria-label={t("provider.picker.download", { name: railName(provider, t) })}
                          />
                        </Show>
                        <Show when={runtimeAction()}>
                          {(action) => (
                            <Button
                              type="button"
                              size="xs"
                              variant={action() === "Download" ? "default" : "outline"}
                              onClick={() => {
                                const target = status().id;
                                if (action() === "Cancel") void props.onCancelProviderDownload?.(target);
                                else if (action() === "Connect") {
                                  setConnectError(null);
                                  void Promise.resolve(props.onConnectProvider?.(target)).catch((error: unknown) =>
                                    setConnectError(
                                      text.errorMessage(
                                        error,
                                        t("app.provider.connectFailedRetry", { name: railName(provider, t) }),
                                      ),
                                    ),
                                  );
                                } else void props.onDownloadProvider?.(target);
                              }}
                            >
                              {t(RUNTIME_ACTION_LABEL[action()])}
                            </Button>
                          )}
                        </Show>
                      </div>
                    </Show>
                    <Show when={available() && models().some(workspaceOnlyBlocked)}>
                      <div class="provider-model-empty" role="status">
                        {t("provider.picker.workspaceOnlyUnavailable")}
                      </div>
                    </Show>
                    <Show when={!isProxyEndpoint(endpointOfKey(key))}>
                      <Input
                        class="provider-model-search"
                        aria-label={t("provider.picker.search")}
                        placeholder={t("provider.picker.search")}
                        value={search()}
                        onValueChange={setSearch}
                      />
                    </Show>
                    <Show when={!inProxyGroup(key)}>
                      <div class={["provider-model-scroll", fades.classes()]} ref={fades.bind} onScroll={fades.measure}>
                        <Show
                          when={groups().length > 0}
                          fallback={
                            <Show when={available()}>
                              <div class="provider-model-empty" role="status">
                                <Show
                                  when={provider === CUSTOM_RAIL && (!search().trim() || endpointsWaiting())}
                                  fallback={
                                    <Show
                                      when={!search().trim() && endpointModelsElsewhere()}
                                      fallback={
                                        search().trim() ? (
                                          provider === "openrouter" ? (
                                            t("provider.picker.openrouterNoMatches")
                                          ) : (
                                            t("provider.picker.noMatches")
                                          )
                                        ) : // Meta sends a signed-in Muse account an empty list where Muse is not offered (#5983).
                                        provider === "muse" ? (
                                          t("provider.picker.museNoModels")
                                        ) : (
                                          <>
                                            <span>
                                              {t("provider.picker.noModels", { name: railName(provider, t) })}
                                            </span>
                                            <Show when={props.onManageProviders}>
                                              {(manageProviders) => (
                                                <Button
                                                  type="button"
                                                  size="xs"
                                                  variant="outline"
                                                  onClick={() => {
                                                    trigger?.focus({ preventScroll: true });
                                                    setOpen(false);
                                                    if (trigger) manageProviders()(trigger);
                                                  }}
                                                >
                                                  {t("provider.picker.openProviderSettings", {
                                                    name: railName(provider, t),
                                                  })}
                                                </Button>
                                              )}
                                            </Show>
                                          </>
                                        )
                                      }
                                    >
                                      <span>
                                        {t("provider.picker.endpointModelsInCustom", { name: railName(provider, t) })}
                                      </span>
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        onClick={() => {
                                          const custom = providerButtons.get(CUSTOM_RAIL);
                                          selectRailProvider(CUSTOM_RAIL);
                                          custom?.focus({ preventScroll: true });
                                          queueMicrotask(() => custom?.focus({ preventScroll: true }));
                                        }}
                                      >
                                        {t("provider.picker.showCustomModels")}
                                      </Button>
                                    </Show>
                                  }
                                >
                                  <Show
                                    when={props.customProviders?.length && endpointsRead()}
                                    fallback={
                                      <Show when={!props.customProviders?.length}>
                                        <span>{t("provider.picker.customEmpty")}</span>
                                      </Show>
                                    }
                                  >
                                    <span>
                                      {props.customProviders?.some(
                                        (endpoint) => !endpoint.hasApiKey && endpointNeedsApiKey(endpoint.baseUrl),
                                      )
                                        ? t("provider.picker.customNoKey")
                                        : t("provider.picker.customUnlisted", {
                                            name: railName(endpointStatus().id, t),
                                          })}
                                    </span>
                                    <Show when={props.onManageProviders}>
                                      {(manageProviders) => (
                                        <Button
                                          type="button"
                                          size="xs"
                                          variant="outline"
                                          onClick={() => {
                                            trigger?.focus({ preventScroll: true });
                                            setOpen(false);
                                            if (trigger) manageProviders()(trigger);
                                          }}
                                        >
                                          {t("provider.picker.editEndpoints")}
                                        </Button>
                                      )}
                                    </Show>
                                  </Show>
                                </Show>
                              </div>
                            </Show>
                          }
                        >
                          {modelList({
                            label: t("provider.picker.models", { name: railName(provider, t) }),
                            groups: groups(),
                          })}
                          <Show when={folds()}>
                            <Button
                              type="button"
                              variant="ghost"
                              class="provider-model-option provider-model-older"
                              aria-expanded={olderExpanded()}
                              onClick={() => setShowOlder((shown) => !shown)}
                            >
                              <span class="provider-model-option-name">
                                <span>{t("provider.picker.olderModels")}</span>
                                <small>{older().length}</small>
                              </span>
                              <ChevronDownIcon />
                            </Button>
                          </Show>
                          <Show when={olderGroups().length > 0}>
                            {modelList({
                              label: t("provider.picker.olderModelsList", { name: railName(provider, t) }),
                              groups: olderGroups(),
                            })}
                          </Show>
                        </Show>
                      </div>
                    </Show>
                    <Show when={effortOptions().length > 0}>
                      <div class="provider-model-effort">
                        <span>{t("provider.picker.effort")}</span>
                        <Select<EffortChoice>
                          class="provider-model-effort-select"
                          options={effortOptions()}
                          optionValue="id"
                          optionTextValue="name"
                          optionDisabled={(option) => option.locked === true}
                          sameWidth={!effortLimit()}
                          placement={effortLimit() ? "bottom-end" : undefined}
                          value={effortOptions().find((option) => !option.locked && option.id === effortValue())}
                          onChange={(option) => option && chooseEffort(option.id)}
                          itemComponent={(item) => (
                            <SelectItem item={item.item}>
                              <span class="provider-model-effort-item">
                                {item.item.rawValue.name}
                                <Show when={item.item.rawValue.locked}>
                                  <Lock class="provider-model-effort-lock" aria-hidden="true" />
                                </Show>
                              </span>
                            </SelectItem>
                          )}
                        >
                          <SelectTrigger
                            size="sm"
                            aria-label={t("provider.picker.effortLabel")}
                            disabled={effortLocked()}
                          >
                            <SelectValue<EffortChoice>>
                              {(state) => state.selectedOption()?.name ?? t("provider.picker.selectEffort")}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent
                            class={cx(
                              "provider-model-effort-content",
                              effortLimit() && "provider-model-effort-limited",
                            )}
                            footer={
                              effortLimit() ? (
                                <Text variant="caption" tone="muted" class="provider-model-effort-note">
                                  {t("provider.picker.effortLimited", {
                                    effort: reasoningLabel(effortLimit() ?? "medium", t),
                                  })}
                                </Text>
                              ) : undefined
                            }
                          />
                        </Select>
                      </div>
                    </Show>
                    <Show when={ownsSelection() && effortOptions().length === 0 && selectedFixed()?.effort}>
                      {(effort) => (
                        <div class="provider-model-effort">
                          <span>{t("provider.picker.effort")}</span>
                          <span>
                            {t("provider.picker.effortFixed", {
                              effort: reasoningLabel(effort(), t),
                              provider: railName(provider, t),
                            })}
                          </span>
                        </div>
                      )}
                    </Show>
                    <Show when={ownsSelection() && selectedModel()?.fastServiceTier && props.onFastModeChange}>
                      <div class="provider-model-effort">
                        <span>{t("provider.picker.speed")}</span>
                        <Select<SpeedOption>
                          class="provider-model-effort-select"
                          options={selectedModel()?.ultrafastServiceTier ? ALL_SPEEDS : FAST_SPEEDS}
                          optionValue="id"
                          optionTextValue={(option) => speedName(option.id, t)}
                          value={SPEED_OPTIONS[speed()]}
                          sameWidth={false}
                          placement="bottom-end"
                          onChange={(option) => {
                            if (!option || option.id === savedSpeed() || props.disabled || effortLocked()) return;
                            props.onFastModeChange?.(option.id !== "standard", option.id === "ultrafast");
                          }}
                          itemComponent={(item) => (
                            <SelectItem item={item.item} class="provider-model-speed-item">
                              <span class="provider-model-speed-name">{speedName(item.item.rawValue.id, t)}</span>
                              <Text variant="caption" tone="muted">
                                {t(SPEED_TEXT[item.item.rawValue.id])}
                              </Text>
                            </SelectItem>
                          )}
                        >
                          <SelectTrigger
                            size="sm"
                            aria-label={t("provider.picker.speed")}
                            disabled={props.disabled || effortLocked()}
                          >
                            <SelectValue<SpeedOption>>
                              {(state) => {
                                const option = state.selectedOption();
                                return option ? speedName(option.id, t) : null;
                              }}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent class="provider-model-effort-content provider-model-speed-content" />
                        </Select>
                      </div>
                    </Show>
                  </Tabs.Content>
                );
              }}
            </For>
          </Tabs.Root>
        </ProviderPickerPanel>
      </Popover.Root>
    </div>
  );
}

function pickerModelKey(model: PickerModel): string {
  return `${model.provider}:${model.id}`;
}

function displayModelName(name: string | undefined, fallback: string): string {
  return name?.replace(/^[\s:–—-]+/, "") || fallback;
}

interface FixedModelSettings {
  context: string | null;
  effort: AgentReasoningEffort | null;
  fast: boolean;
}

function fixedModelSettings(model: ClientAgentModelOption | undefined): FixedModelSettings | null {
  if (model?.provider !== "cursor") return null;
  const params = /\[([^\]]*)\]$/u.exec(model.id)?.[1];
  if (!params) return null;
  const settings: FixedModelSettings = { context: null, effort: null, fast: false };
  for (const pair of params.split(",")) {
    const [key, value = ""] = pair.split("=");
    if (key === "context" && /^\d+(?:\.\d+)?[km]$/iu.test(value)) settings.context = value;
    else if ((key === "reasoning" || key === "effort" || key === "reasoning_effort") && isReasoningEffort(value))
      settings.effort = value;
    else if (key === "fast") settings.fast = value === "true";
  }
  return settings;
}

function fixedModelSettingsText(settings: FixedModelSettings | null, t: AppTranslate): string {
  if (!settings) return "";
  return [
    settings.context,
    settings.effort && reasoningLabel(settings.effort, t),
    settings.fast && t("provider.picker.fast"),
  ]
    .filter(Boolean)
    .join(" · ");
}

type Speed = "standard" | "fast" | "ultrafast";

interface SpeedOption {
  id: Speed;
}

const SPEED_OPTIONS: Record<Speed, SpeedOption> = {
  standard: { id: "standard" },
  fast: { id: "fast" },
  ultrafast: { id: "ultrafast" },
};
const FAST_SPEEDS: SpeedOption[] = [SPEED_OPTIONS.standard, SPEED_OPTIONS.fast];
const ALL_SPEEDS: SpeedOption[] = [...FAST_SPEEDS, SPEED_OPTIONS.ultrafast];

const SPEED_NAME: Record<Speed, AppTextKey> = {
  standard: "provider.picker.standard",
  fast: "provider.picker.fast",
  ultrafast: "provider.picker.ultrafast",
};
const SPEED_TEXT: Record<Speed, AppTextKey> = {
  standard: "provider.picker.standardText",
  fast: "provider.picker.fastText",
  ultrafast: "provider.picker.ultrafastText",
};

function speedName(speed: Speed, t: AppTranslate): string {
  return t(SPEED_NAME[speed]);
}

interface EffortChoice {
  id: string;
  name: string;
  locked?: boolean;
}

const CLAUDE_EFFORT_LEVELS: AgentReasoningEffort[] = ["low", "medium", "high", "xhigh", "max"];

export function reasoningLabel(effort: AgentReasoningEffort, t: AppTranslate = currentText().t): string {
  return t(REASONING_LABEL[effort]);
}

/** A custom endpoint gets the logo of its own brand, or a monogram of its name. Never the app's mark. */
function EndpointMark(props: { endpoint: CustomProviderSummary; large?: boolean | undefined }) {
  const classes = () => cx("provider-model-mark", props.large && "provider-model-mark-large");
  const brand = () => endpointBrand(props.endpoint);
  return (
    <Show
      when={brand()}
      fallback={
        <span class={cx(classes(), "provider-model-monogram")} aria-hidden="true">
          {endpointMonogram(props.endpoint.name)}
        </span>
      }
    >
      {(variant) => <ProviderLogo provider={variant()} class={classes()} />}
    </Show>
  );
}

function ProviderMark(props: { provider: RailId; large?: boolean | undefined }) {
  const classes = () => cx("provider-model-mark", props.large && "provider-model-mark-large");
  return (
    <Show when={props.provider !== CUSTOM_RAIL} fallback={<SlidersHorizontal class={classes()} />}>
      <ProviderLogo provider={wireProvider(props.provider)} class={classes()} />
    </Show>
  );
}

function ChevronDownIcon() {
  return (
    <svg class="provider-model-chevron ui-glyph-16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="m4.5 6.25 3.5 3.5 3.5-3.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg class="provider-model-check" viewBox="0 0 16 16" aria-hidden="true">
      <path d="m3 8.25 3.1 3.1L13 4.8" />
    </svg>
  );
}
