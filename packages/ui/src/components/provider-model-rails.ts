import type {
  AgentModelId,
  AgentProviderId,
  AgentProviderStatus,
  AgentStatus,
  ClientAgentModelOption,
  CustomAgentSummary,
  CustomProviderHarness,
  CustomProviderSummary,
  ProviderAccountStatus,
  ProviderRuntimeStatus,
} from "@openbot/contracts/ipc";
import {
  agentProviderCliName,
  agentProviderName,
  CONNECTED_ACCOUNT_PROVIDERS,
  customAgentIdOfModel,
  DEFAULT_CUSTOM_PROVIDER_HARNESS,
  DEFAULT_PROVIDER_ACCOUNT_ID,
  defaultProviderModel,
  isCustomProviderHarness,
  isHiddenProvider,
  isKnownAgentProvider,
  PICKER_PROVIDERS,
} from "@openbot/contracts/ipc";
import type { AppTranslate } from "@openbot/i18n";
import { createMemo } from "solid-js";
import type { TextValue } from "../text";
import { isApiKeyAccount, providerAccountName } from "./provider-accounts";
import {
  customProviderIds,
  endpointIdOfModel,
  isCustomEndpointModel,
  isCustomModel,
  isFreeHarnessModel,
  type PickerModel,
  pickerModels,
  providerAvailability,
  providerTurnedOff,
  providerUsable,
} from "./provider-model-options";

interface ProviderModelRailsOptions {
  provider: AgentProviderId;
  value: AgentModelId;
  modelOptions: ClientAgentModelOption[];
  agentStatus: AgentStatus;
  accountChoice?: boolean;
  providerAccountId?: string | null | undefined;
  customAgents?: readonly CustomAgentSummary[] | undefined;
  customProviders?: readonly CustomProviderSummary[] | undefined;
  runtimeStatuses?: Partial<Record<AgentProviderId, ProviderRuntimeStatus>> | undefined;
}

type PickerText = Pick<TextValue, "t" | "sourceText">;

export type RailId = AgentProviderId | "custom";

export const CUSTOM_RAIL = "custom" as const;

const PROVIDERS: readonly RailId[] = [
  PICKER_PROVIDERS[0],
  CUSTOM_RAIL,
  ...PICKER_PROVIDERS.slice(1),
  "openrouter",
].filter((rail): rail is RailId => rail !== undefined);

export const ENDPOINT_KEY = "custom:";
export const FREE_PROXY_ENDPOINT = "dani-free";
const FREE_PROXY_CLOUD_ENDPOINT = "dani-free-cloud";
const PROXY_ENDPOINTS: readonly string[] = [FREE_PROXY_ENDPOINT, FREE_PROXY_CLOUD_ENDPOINT];
export const RAIL_PROVIDERS: readonly RailId[] = ["claude", "codex", "openrouter"];
const FREE_AUTO_MODEL_ID = "dani-free-auto";
export const GROUP_KEY = "custom:dani-model" as const;

export function isProxyEndpoint(id: string | null | undefined): boolean {
  return id !== null && id !== undefined && PROXY_ENDPOINTS.includes(id);
}

function isRetiredProxyEndpoint(id: string | null | undefined): boolean {
  return id !== null && id !== undefined && !isProxyEndpoint(id) && /^dani-free[-_]/iu.test(id);
}

/**
 * The custom rail's entries: the app's own two models first, then every endpoint the person saved.
 *
 * The app's own models are listed whether or not the store has a record for them. A missing record means the seed
 * failed, and an app whose own model is absent from its own picker is worse than one that shows the model and says
 * why it cannot be used yet: the person sees Model 1 and Model 2, which is the only thing the picker is for. A record
 * under an older id is still hidden, because two rows for one model is worse than one row that is missing.
 */
export function customRailKeys(stored: readonly CustomProviderSummary[]): RailKey[] {
  const saved = stored
    .filter((endpoint) => !isRetiredProxyEndpoint(endpoint.id))
    .map((endpoint): RailKey => `${ENDPOINT_KEY}${endpoint.id}`);
  const missing = PROXY_ENDPOINTS.map((id): RailKey => `${ENDPOINT_KEY}${id}`).filter((key) => !saved.includes(key));
  return [...missing, ...saved];
}

/** Whether the store actually holds a record for this entry. A listed entry without one cannot be dialled. */
export function hasStoredEndpoint(stored: readonly CustomProviderSummary[], id: string | null): boolean {
  return id !== null && stored.some((endpoint) => endpoint.id === id);
}

export function displaySafe(text: string, fallback: string): string {
  return /:\/\//u.test(text) || /:\d{2,5}(?:$|[\s/?#])/u.test(text) ? fallback : text;
}

function wireModelId(modelId: string): string {
  if (!modelId.startsWith(ENDPOINT_KEY)) return modelId;
  const rest = modelId.slice(ENDPOINT_KEY.length);
  const separator = rest.indexOf(":");
  return separator > 0 ? rest.slice(separator + 1) : rest;
}

export type RailKey = RailId | `${AgentProviderId}:${string}` | `custom:${string}`;

export function endpointOfKey(key: RailKey): string | null {
  return key.startsWith(ENDPOINT_KEY) ? key.slice(ENDPOINT_KEY.length) : null;
}

export function endpointOfModel(modelId: string | null | undefined): string | null {
  return endpointIdOfModel(modelId);
}

export function railOf(key: RailKey): RailId {
  const rail = key.split(":", 1)[0];
  return PROVIDERS.find((candidate) => candidate === rail) ?? CUSTOM_RAIL;
}

export function wireProvider(rail: RailId): AgentProviderId {
  return rail === CUSTOM_RAIL ? "opencode" : rail;
}

function isHarnessRail(rail: RailId): boolean {
  return rail === "dani" || rail === "hermes";
}

export function railName(rail: RailId, t: AppTranslate): string {
  if (rail === CUSTOM_RAIL) return t("provider.picker.custom");
  if (rail === "codex") return t("provider.picker.railCodex");
  // The harness row is never named after the provider: the picker shows "Dani Model", and its rows are Model 1 and
  // Model 2. A provider-style name here is the one place the old naming could still surface.
  return isHarnessRail(rail) ? t("provider.picker.groupModel") : agentProviderName(rail);
}

export function railDefaultModel(rail: RailId): AgentModelId | null {
  return rail === CUSTOM_RAIL ? null : defaultProviderModel(rail);
}

function providerSummary(provider: AgentProviderId, status: AgentProviderStatus, text: PickerText): string {
  if (isHarnessRail(provider)) {
    return status.state === "available"
      ? text.t("provider.picker.freeProxyReady")
      : providerStatusLabel(status.state, text.t);
  }
  if (status.state === "available") {
    return status.version
      ? `${status.version} (${agentProviderCliName(provider)})`
      : text.t("provider.picker.cliReady", { cli: agentProviderCliName(provider) });
  }
  return status.message ? text.sourceText(status.message) : providerStatusLabel(status.state, text.t);
}

function providerHeadingSummary(provider: AgentProviderId, status: AgentProviderStatus, text: PickerText): string {
  if (status.state === "available") return providerSummary(provider, status, text);
  return providerStatusLabel(status.state, text.t);
}

function providerStatusLabel(state: AgentProviderStatus["state"], t: AppTranslate): string {
  if (state === "sign-in-required") return t("provider.status.signInRequired");
  if (state === "not-installed") return t("provider.status.notInstalled");
  if (state === "outdated") return t("provider.status.updateRequired");
  if (state === "error") return t("provider.status.unavailable");
  return t("provider.status.checking");
}

export function createProviderModelRails(props: ProviderModelRailsOptions, text: PickerText) {
  const { t } = text;
  const connectedWithModels = (provider: AgentProviderId) =>
    props.provider === provider ||
    (props.modelOptions.some((option) => option.provider === provider) &&
      providerAvailability(props.agentStatus, props.modelOptions, provider, t).state === "available");
  const visibleProviders = createMemo(() =>
    PROVIDERS.filter(
      (provider) =>
        provider === CUSTOM_RAIL ||
        RAIL_PROVIDERS.includes(provider) ||
        (!providerTurnedOff(props.agentStatus, provider) &&
          !isHiddenProvider(provider) &&
          (!CONNECTED_ACCOUNT_PROVIDERS.includes(provider) || connectedWithModels(provider))),
    ),
  );
  const railPool = (rail: RailId) => {
    if (rail === CUSTOM_RAIL) return null;
    const status = props.agentStatus?.providers?.find((row) => row.id === rail);
    const pool = status?.accountPool;
    if (!pool) return null;
    const accounts = status?.accounts ?? [];
    const members = accounts.filter(
      (account) => !isApiKeyAccount(account.id, rail) && !pool.leftOut.includes(account.id),
    );
    const accountsText = t("provider.account.count", { count: members.length });
    const summary = t("provider.account.poolCount", { accounts: accountsText });
    return {
      inUse: pool.inUse,
      summary:
        pool.inUse && accounts.some((account) => account.id === pool.inUse)
          ? t("provider.account.poolInUse", { pool: summary, name: providerAccountName(t, accounts, pool.inUse) })
          : summary,
    };
  };
  const railAccounts = (rail: RailId): readonly ProviderAccountStatus[] => {
    if (!props.accountChoice || rail === CUSTOM_RAIL) return [];
    const accounts = props.agentStatus?.providers?.find((status) => status.id === rail)?.accounts ?? [];
    if (railPool(rail)) return accounts.filter((account) => isApiKeyAccount(account.id, rail));
    return accounts.length > 1 ? accounts : [];
  };
  const railEntryKeys = (rail: RailId): RailKey[] => {
    const accounts = railAccounts(rail);
    if (!accounts.length) return [rail];
    const keys = accounts.map((account) =>
      account.id === DEFAULT_PROVIDER_ACCOUNT_ID ? rail : (`${rail}:${account.id}` as const),
    );
    return railPool(rail) ? [rail, ...keys] : keys;
  };
  const railKeysUnordered = createMemo<RailKey[]>(() =>
    visibleProviders().flatMap((rail): RailKey[] => {
      if (rail === CUSTOM_RAIL) {
        const endpoints = customRailKeys(props.customProviders ?? []);
        return agentCount() > 0 || endpoints.length === 0 ? [...endpoints, rail] : endpoints;
      }
      return railEntryKeys(rail);
    }),
  );
  const railKeys = createMemo<RailKey[]>(() => {
    const keys = railKeysUnordered();
    const proxies = PROXY_ENDPOINTS.map((id): RailKey => `${ENDPOINT_KEY}${id}`).filter((key) => keys.includes(key));
    const group = proxies.length ? [GROUP_KEY] : [];
    const rest = proxies.length
      ? keys.filter((key) => !proxies.includes(key) && railOf(key) !== "dani" && railOf(key) !== "hermes")
      : keys;
    const named = RAIL_PROVIDERS.flatMap((rail) => railEntryKeys(rail));
    const others = rest.filter((key) => !named.includes(key) && railOf(key) !== CUSTOM_RAIL);
    const custom = rest.filter((key) => railOf(key) === CUSTOM_RAIL);
    return [...group, ...named, ...others, ...custom];
  });
  const chosenAccount = (provider: AgentProviderId, accountId: string | null): string | null | undefined => {
    if (!railAccounts(provider).length) return undefined;
    const keepsPoolPick = railPool(provider) && accountId === null && currentAccount() === null;
    return keepsPoolPick ? undefined : accountId;
  };
  const currentAccount = (): string | null => {
    const id = props.providerAccountId;
    return id && railAccounts(props.provider).some((account) => account.id === id) ? id : null;
  };
  const customIds = createMemo(() => customProviderIds(props.customProviders ?? []));
  const proxyRouteOfValue = (): string | null => {
    const endpoint = endpointOfModel(props.value);
    if (isProxyEndpoint(endpoint) || isRetiredProxyEndpoint(endpoint)) return endpoint;
    return /dani[-/](?:free[-/])?auto$/iu.test(props.value) ? FREE_PROXY_ENDPOINT : null;
  };
  const activeRouteKey = (): RailKey | null => {
    const route = proxyRouteOfValue();
    return route ? `${ENDPOINT_KEY}${route}` : null;
  };
  const activeProvider = (): RailId =>
    proxyRouteOfValue() !== null ||
    props.provider === "acp" ||
    isCustomEndpointModel(props.provider, props.value, customIds())
      ? CUSTOM_RAIL
      : props.provider;
  const activeKey = (): RailKey => {
    const route = proxyRouteOfValue();
    if (route) return `${ENDPOINT_KEY}${route}`;
    const account = currentAccount();
    const rail = activeProvider();
    if (rail === CUSTOM_RAIL) {
      const endpoint = endpointOfModel(props.value);
      return endpoint && isCustomEndpointModel(props.provider, props.value, customIds())
        ? `${ENDPOINT_KEY}${endpoint}`
        : rail;
    }
    return account ? `${rail}:${account}` : rail;
  };
  function railModelOptions(rail: RailId): ClientAgentModelOption[] {
    const options = props.modelOptions.filter(
      (option) => option.listing !== "kept" || (option.provider === props.provider && option.id === props.value),
    );
    if (rail === CUSTOM_RAIL) return options.filter((option) => isCustomModel(option, customIds()));
    return options.filter((option) => option.provider === rail && option.provider !== "acp");
  }

  function agentCount(): number {
    if (!props.agentStatus.providers?.some((item) => item.id === "acp")) return 0;
    if (props.customAgents) return props.customAgents.length;
    const ids = props.modelOptions.flatMap((option) =>
      option.provider === "acp" ? [customAgentIdOfModel(option.id) ?? option.id] : [],
    );
    return new Set(ids).size;
  }
  const customSummary = () => {
    const endpoints = props.customProviders?.length ?? 0;
    const agents = agentCount();
    if (agents === 0) {
      return endpoints === 0 ? t("provider.picker.noEndpoints") : t("provider.endpointCount", { count: endpoints });
    }
    if (endpoints === 0) return t("provider.customAgentCount", { count: agents });
    return t("provider.picker.customCounts", {
      endpoints: t("provider.endpointCount", { count: endpoints }),
      agents: t("provider.customAgentCount", { count: agents }),
    });
  };
  const endpointStatus = (): AgentProviderStatus => {
    const status = (harness: CustomProviderHarness) =>
      providerAvailability(props.agentStatus, props.modelOptions, harness, t);
    const reported = props.modelOptions
      .filter((option) => option.provider !== "acp" && isCustomEndpointModel(option.provider, option.id, customIds()))
      .map((option) => option.provider);
    const harnesses = [...new Set([...reported, ...customIds().values()])].filter(isCustomProviderHarness);
    const available = harnesses.find((harness) => status(harness).state === "available");
    return status(available ?? harnesses[0] ?? DEFAULT_CUSTOM_PROVIDER_HARNESS);
  };
  const endpointsRead = (): boolean => {
    const harnesses = new Set<string>(customIds().values());
    const rows = props.agentStatus.providers?.filter((row) => harnesses.has(row.id)) ?? [];
    return rows.length > 0 && rows.every((row) => row.endpointsPending === false);
  };
  const endpointsWaiting = (): boolean => {
    if (!props.customProviders?.length) return false;
    const harnesses = new Set<string>(customIds().values());
    return props.agentStatus.providers?.some((row) => harnesses.has(row.id) && row.endpointsPending === true) ?? false;
  };
  const railStatus = (rail: RailId): AgentProviderStatus => {
    if (rail !== CUSTOM_RAIL) return providerAvailability(props.agentStatus, props.modelOptions, rail, t);
    const endpoints = endpointStatus();
    if (agentCount() === 0) return endpoints;
    const agents = providerAvailability(props.agentStatus, props.modelOptions, "acp", t);
    if (!props.customProviders?.length) return agents;
    return endpoints.state === "available" || agents.state !== "available" ? endpoints : agents;
  };
  const entryAccount = (key: RailKey) => {
    const rail = railOf(key);
    const accounts = railAccounts(rail);
    const id = key === rail ? DEFAULT_PROVIDER_ACCOUNT_ID : key.slice(rail.length + 1);
    const index = accounts.findIndex((account) => account.id === id);
    const account = accounts[index];
    return account ? { account, number: index + 1, name: providerAccountName(t, accounts, id) } : null;
  };
  const routeRow = (endpoint: string): PickerModel => {
    const name = proxyEntryName(endpoint);
    const stored = props.customProviders?.find((entry) => entry.id === endpoint);
    const listed = props.modelOptions.find(
      (option) =>
        isCustomEndpointModel(option.provider, option.id, customIds()) && endpointOfModel(option.id) === endpoint,
    );
    const modelId = stored?.models[0]?.id ?? (listed ? wireModelId(listed.id) : FREE_AUTO_MODEL_ID);
    const provider: AgentProviderId = listed && isKnownAgentProvider(listed.provider) ? listed.provider : "dani";
    return {
      id: `${ENDPOINT_KEY}${endpoint}:${modelId}`,
      provider,
      name,
      service: name,
      free: true,
      variants: [],
    };
  };
  const entryModelOptions = (key: RailKey): PickerModel[] => {
    const all = railModelOptions(railOf(key));
    const endpoint = endpointOfKey(key);
    const isEndpointModel = (option: ClientAgentModelOption) =>
      isCustomEndpointModel(option.provider, option.id, customIds());
    const shared = endpoint
      ? all.filter((option) => isEndpointModel(option) && endpointOfModel(option.id) === endpoint)
      : railOf(key) === CUSTOM_RAIL
        ? all.filter((option) => option.provider === "acp")
        : all.filter(
            (option) =>
              !isEndpointModel(option) &&
              ((option.provider !== "dani" && option.provider !== "hermes") ||
                isFreeHarnessModel(option) ||
                (option.provider === props.provider && option.id === props.value)),
          );
    if (isProxyEndpoint(endpoint) && endpoint !== null) return [routeRow(endpoint)];
    const own = entryAccount(key)?.account.models ?? [];
    const sharedRows = pickerModels(shared, props.customProviders);
    return own.length ? [...sharedRows, ...pickerModels(own, props.customProviders)] : sharedRows;
  };
  const entryStatus = (key: RailKey): AgentProviderStatus => {
    const status = railStatus(railOf(key));
    const entry = entryAccount(key);
    if (!entry || entry.account.id === DEFAULT_PROVIDER_ACCOUNT_ID || entry.account.state === "connected") {
      return status;
    }
    const { connectionState: _connection, ...rest } = status;
    return {
      ...rest,
      state:
        entry.account.state === "checking" || entry.account.state === "connecting" ? "checking" : "sign-in-required",
      message: entry.account.message,
    };
  };
  const inProxyGroup = (key: RailKey): boolean => key === GROUP_KEY || isProxyEndpoint(endpointOfKey(key));
  const proxyEntryName = (id: string | null): string =>
    id === FREE_PROXY_CLOUD_ENDPOINT ? t("provider.picker.modelTwo") : t("provider.picker.modelOne");
  const endpointName = (id: string): string =>
    isProxyEndpoint(id) || isRetiredProxyEndpoint(id)
      ? proxyEntryName(id)
      : displaySafe(
          props.customProviders?.find((endpoint) => endpoint.id === id)?.name ?? id,
          t("provider.picker.customEndpoint"),
        );
  const entryName = (key: RailKey): string => {
    const endpoint = endpointOfKey(key);
    if (endpoint) return endpointName(endpoint);
    const entry = entryAccount(key);
    return entry ? `${railName(railOf(key), t)} · ${entry.name}` : railName(railOf(key), t);
  };
  const panelName = (key: RailKey): string => (inProxyGroup(key) ? t("provider.picker.groupModel") : entryName(key));
  const entryUsable = (key: RailKey): boolean => {
    if (key === activeKey()) return true;
    // A listed entry with no record behind it cannot be dialled: it shows, and it shows as unavailable.
    const endpoint = endpointOfKey(key);
    if (isProxyEndpoint(endpoint) && !hasStoredEndpoint(props.customProviders ?? [], endpoint)) return false;
    if (
      railOf(key) === CUSTOM_RAIL &&
      !props.customProviders?.length &&
      agentCount() === 0 &&
      !railModelOptions(CUSTOM_RAIL).length
    ) {
      return false;
    }
    const status = entryStatus(key);
    return providerUsable(status, props.runtimeStatuses?.[status.id]);
  };
  const modelKeys = (): RailKey[] => {
    const ids = new Set((props.customProviders ?? []).map((endpoint) => endpoint.id));
    return PROXY_ENDPOINTS.filter((id) => ids.has(id)).map((id): RailKey => `${ENDPOINT_KEY}${id}`);
  };
  const flatRowOption = (key: RailKey): PickerModel | undefined => {
    const endpoint = endpointOfKey(key);
    return isProxyEndpoint(endpoint) && endpoint ? routeRow(endpoint) : entryModelOptions(key)[0];
  };
  const modelAvailable = (model: PickerModel): boolean =>
    providerAvailability(props.agentStatus, props.modelOptions, model.provider, t).state === "available";
  const poolSummary = (key: RailKey, status: AgentProviderStatus): string | undefined =>
    status.state === "available" && key === railOf(key) ? railPool(railOf(key))?.summary : undefined;
  const sourceSummary = (key: RailKey, status: AgentProviderStatus): string | undefined => {
    const rail = railOf(key);
    const source = status.modelSource;
    if (rail === CUSTOM_RAIL || isHarnessRail(rail) || key !== rail || status.state !== "available" || !source) {
      return undefined;
    }
    const cli = agentProviderCliName(rail);
    return source.kind === "provider"
      ? t("provider.picker.modelSourceProvider", { name: source.name, cli })
      : t("provider.picker.modelSourceCatalog", { cli });
  };
  const endpointSummary = (id: string): string =>
    isProxyEndpoint(id)
      ? t("provider.picker.freeProxyReady")
      : t("provider.picker.endpointModels", {
          count: props.customProviders?.find((endpoint) => endpoint.id === id)?.models.length ?? 0,
        });
  const railSummary = (key: RailKey, status: AgentProviderStatus): string => {
    const endpoint = endpointOfKey(key);
    if (endpoint) return endpointSummary(endpoint);
    const rail = railOf(key);
    return rail === CUSTOM_RAIL
      ? customSummary()
      : (sourceSummary(key, status) ?? poolSummary(key, status) ?? providerSummary(rail, status, text));
  };
  const railHeadingSummary = (key: RailKey, status: AgentProviderStatus): string => {
    const endpoint = endpointOfKey(key);
    if (endpoint)
      return status.state === "available" ? endpointSummary(endpoint) : providerStatusLabel(status.state, t);
    const rail = railOf(key);
    if (rail !== CUSTOM_RAIL)
      return sourceSummary(key, status) ?? poolSummary(key, status) ?? providerHeadingSummary(rail, status, text);
    return status.state === "available" ? customSummary() : providerStatusLabel(status.state, t);
  };

  return {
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
  };
}
