import type {
  AvatarImageInput,
  HostedSitesDesktopApi,
  HostStatus,
  InviteSummary,
  ServerAppearance,
  ServerSummary,
  TeamInviteSummary,
  TeamPresenceMember,
  UpdateTeamMemberInput,
} from "@dani-dex/contracts/ipc";
import { CRM_CAPABILITY } from "@dani-dex/contracts/team-protocol/crm-v1";
import { classifyFailure } from "@dani-dex/telemetry";
import {
  Alert,
  AlertActions,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  Button,
  ItemGroup,
  RefreshCw,
  SettingsSection,
  ShieldCheck,
  Sparkles,
  Store,
  Tabs,
  Text,
} from "@dani-dex/ui";
import type { LicenseCalls } from "@dani-dex/ui/features/billing/license-store";
import type { ProviderSettingsDetail } from "@dani-dex/ui/features/settings/ProviderSettingsPage";
import {
  SaveBarDock,
  type SettingsCrumb,
  SettingsDialogShell,
  SettingsNavGroupLabel,
  type SettingsPagePlacement,
} from "@dani-dex/ui/features/settings/SettingsDialogShell";
import { SettingsHostedSitesTab } from "@dani-dex/ui/features/settings/SettingsHostedSitesTab";
import { SettingsTabPanel, settingsPanelShown } from "@dani-dex/ui/features/settings/SettingsTabPanel";
import {
  createSettingsHostedSitesStore,
  type HostedSiteDeleteResult,
} from "@dani-dex/ui/features/settings/stores/hosted-sites-store";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js";
import { actionToast } from "../../action-toast";
import { type ServerBrowserProfilesOptions, ServerBrowserProfilesPanel } from "../browser/ServerBrowserProfilesPanel";
import type { CrmHost } from "../crm/crm-port";
import { type ServerStorageOptions, ServerStoragePanel } from "../files/ServerStoragePanel";
import { hostedPlanStorageGb } from "../files/storage-usage";
import { type HostProviderSettings, HostProviderSettingsPanel } from "../settings/ProviderSettingsSection";
import type {
  HostClaudeCompactWindowOptions,
  ProviderClaudeCompactWindowSource,
} from "../settings/provider-claude-compact-window";
import type { HostClaudeUserSetupOptions, ProviderClaudeUserSetupSource } from "../settings/provider-claude-user-setup";
import type { HostProviderEnvironmentOptions, ProviderEnvironmentSource } from "../settings/provider-environment";
import type { HostDefaultProviderOptions, HostDefaultProviderSource } from "../settings/provider-host-default";
import type { HostModelVisibilityOptions, ProviderModelVisibilitySource } from "../settings/provider-model-visibility";
import type { HostPromptCacheTtlOptions, ProviderPromptCacheSource } from "../settings/provider-prompt-cache";
import { type ServerVaultOptions, ServerVaultPanel } from "../vault/ServerVaultPanel";
import { createServerAgentsSection, type ServerAgentDefaultsOptions } from "./ServerAgentsSection";
import { createServerAuditSection, type ServerAuditOptions } from "./ServerAuditSection";
import type { ServerBrowsingMemoryOptions } from "./ServerBrowsingMemorySetting";
import { type CompanySignInCalls, createServerCompanySignInSection } from "./ServerCompanySignInSection";
import { ServerCrmSetting } from "./ServerCrmSetting";
import { ServerDesktopPanel } from "./ServerDesktopPanel";
import { createServerGeneralSection } from "./ServerGeneralSection";
import {
  type HermesFolderPlace,
  type ServerImportDetail,
  type ServerImportOptions,
  ServerImportPanel,
} from "./ServerImportPanel";
import type { ServerMediaApprovalOptions } from "./ServerMediaApprovalSetting";
import { createServerMembersSection } from "./ServerMembersSection";
import type { ServerMemoryLimitOptions } from "./ServerMemoryLimitSetting";
import type { ServerMemoryReviewOptions } from "./ServerMemoryReviewSetting";
import { createServerMemorySection } from "./ServerMemorySection";
import { createServerOwnerTransferSection, type OwnerTransferCalls } from "./ServerOwnerTransferSection";
import { type ServerPersonalityOptions, ServerPersonalitySetting } from "./ServerPersonalitySetting";
import { createServerRolesSection, type ServerAgentAccessOptions } from "./ServerRolesSection";
import { type ServerRoutineFeedOptions, ServerRoutineFeedPanel } from "./ServerRoutineFeedPanel";
import type { ServerSignalHomeOptions } from "./ServerSignalHomeSetting";
import type { ServerSkillLearningOptions } from "./ServerSkillLearningSetting";
import type { ServerTimezoneOptions } from "./ServerTimezoneSetting";
import { type ServerTransferOptions, ServerTransferPanel } from "./ServerTransferPanel";
import type { ServerTurnLimitsOptions } from "./ServerTurnLimitsSetting";
import { type ServerUpdateOptions, ServerUpdatePanel } from "./ServerUpdatePanel";
import type { ServerVoiceModelOptions } from "./ServerVoiceModelSetting";
import { PROVIDER_SEARCH_NAMES, serverCanAdminister, serverRoleCanAdminister } from "./server-capabilities";
import type { ServerSettingsSectionHost } from "./server-settings-section";
import {
  SERVER_NAV_SECTIONS,
  SERVER_SECTION_ROWS,
  SERVER_SECTIONS,
  type ServerSettingsSection,
} from "./server-settings-sections";

export type { ServerSettingsSection };

export interface ServerSettingsModalProps {
  open: boolean;
  platform: "darwin" | "win32" | "linux";
  remoteDesktopSupported?: boolean;
  server: ServerSummary;
  hostStatus?: HostStatus | null;
  members: TeamPresenceMember[];
  invites: TeamInviteSummary[];
  loading?: boolean;
  loadError?: string | null;
  restoreFocusTarget?: HTMLElement | null;
  onRetry: () => Promise<void>;
  onSaveIdentity: (input: { serverName: string; logo?: AvatarImageInput | null }) => Promise<void>;
  onSaveAppearance?: ((appearance: ServerAppearance | null) => Promise<void>) | undefined;
  onSetPublished: (published: boolean) => Promise<void>;
  onRotateHostKey?: (() => Promise<void>) | undefined;
  onCreateInvite: (input: {
    role: "admin" | "member";
    email?: string;
    permanent?: boolean;
    expiresInSeconds?: number;
  }) => Promise<InviteSummary>;
  license?: Pick<LicenseCalls, "getState" | "setUsers" | "changePlan"> | undefined;
  companySignIn?: CompanySignInCalls | undefined;
  ownerTransfer?: OwnerTransferCalls | undefined;
  onDownloadDesktopApp?: (() => void) | undefined;
  onContactUs?: () => void;
  onUpdateMember: (input: UpdateTeamMemberInput) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onLeaveServer?: () => Promise<void>;
  onRemoveServer?: (() => Promise<void>) | undefined;
  onOpenScreenRecordingSettings: () => Promise<void>;
  onRecheckScreenRecording: () => Promise<void>;
  storage?: ServerStorageOptions | undefined;
  hostedSites?: ServerHostedSitesOptions | undefined;
  providers?: HostProviderSettings | undefined;
  onSwitchToManageProviders?: (() => void) | undefined;
  agentImport?: ServerImportOptions | undefined;
  instanceTransfer?: ServerTransferOptions | undefined;
  hostUpdate?: ServerUpdateOptions | undefined;
  hostTimezone?: ServerTimezoneOptions | undefined;
  hostVoiceModel?: ServerVoiceModelOptions | undefined;
  hostSignalHome?: ServerSignalHomeOptions | undefined;
  hostTurnLimits?: ServerTurnLimitsOptions | undefined;
  mediaApprovalCredits?: ServerMediaApprovalOptions | undefined;
  hostPersonality?: ServerPersonalityOptions | undefined;
  hostMemoryLimit?: ServerMemoryLimitOptions | undefined;
  memoryReview?: ServerMemoryReviewOptions | undefined;
  skillLearning?: ServerSkillLearningOptions | undefined;
  browsingMemory?: ServerBrowsingMemoryOptions | undefined;
  hostPromptCacheTtl?: HostPromptCacheTtlOptions | undefined;
  claudeUserSetup?: HostClaudeUserSetupOptions | undefined;
  claudeCompactWindow?: HostClaudeCompactWindowOptions | undefined;
  providerEnvironment?: HostProviderEnvironmentOptions | undefined;
  hostModelVisibility?: HostModelVisibilityOptions | undefined;
  hostDefaultProvider?: HostDefaultProviderOptions | undefined;
  agentAccess?: ServerAgentAccessOptions | undefined;
  serverAudit?: ServerAuditOptions | undefined;
  agentDefaults?: ServerAgentDefaultsOptions | undefined;
  routineFeed?: ServerRoutineFeedOptions | undefined;
  browserProfiles?: ServerBrowserProfilesOptions | undefined;
  vault?: ServerVaultOptions | undefined;
  crm?: CrmHost | undefined;
  initialSection?: ServerSettingsSection | null;
  initialSectionRequest?: number | undefined;
  onSectionChange?: ((section: ServerSettingsSection) => void) | undefined;
  page: SettingsPagePlacement | undefined;
  sectionQuery?: string | undefined;
  openFirstSectionRequest?: number | undefined;
  onFirstSectionOpened?: (() => void) | undefined;
  onOpenMarketplaceApps?: (() => void) | undefined;
}

export interface ServerHostedSitesOptions {
  api: Pick<HostedSitesDesktopApi, "list" | "delete">;
  onOpenSite: (url: string) => void;
  trackDelete?: () => (result: HostedSiteDeleteResult) => void;
  onSeePlans?: (() => void) | undefined;
}

export function ServerSettingsModal(props: ServerSettingsModalProps) {
  const { t, errorMessage } = useText();
  const [section, setSection] = createSignal<ServerSettingsSection>("general");
  createEffect(
    () => ({ shown: section(), notify: props.onSectionChange }),
    ({ shown, notify }) => {
      notify?.(shown);
    },
  );
  const [providerDetail, setProviderDetail] = createSignal<ProviderSettingsDetail | null>(null);
  const [importDetail, setImportDetail] = createSignal<ServerImportDetail | null>(null);
  const [vaultDetail, setVaultDetail] = createSignal<SettingsCrumb | null>(null);
  const view = () => props.page?.view;
  const shows = (value: ServerSettingsSection) => settingsPanelShown(view(), section(), value);
  const detailOf = (value: string): SettingsCrumb | null => {
    if (value === "vault") return vaultDetail();
    if (value === "import") return importDetail();
    if (value === "roles") return roles.crumb();
    if (value === "agents") return agents.crumb();
    return value === "providers" ? providerDetail() : null;
  };
  const crumbDetail = () => (view()?.parts() ? null : detailOf(section()));
  function openSection(value: ServerSettingsSection): void {
    setSection(value);
    untrack(view)?.onOpen(value);
  }
  const [busy, setBusy] = createSignal<string | null>(null);
  const [modalElement, setModalElement] = createSignal<HTMLElement | undefined>();
  const [toastHeight, setToastHeight] = createSignal(0);
  let syncedServerId = "";

  const local = () => props.server.kind === "local";
  const hostName = () => (local() ? undefined : props.server.name);
  const remoteDesktopSection = () => props.remoteDesktopSupported !== false && (props.platform === "darwin" || local());
  const configured = () => (local() ? Boolean(props.hostStatus?.configured) : true);
  const actionsAvailable = () => local() || props.server.state === "online";
  const hermesFolderPlace = (): HermesFolderPlace | undefined => {
    if (local()) return "computer";
    return serverCanAdminister(props.server, "hermes-import-v1") ? "server" : undefined;
  };
  function promptCacheSource(): ProviderPromptCacheSource | undefined {
    const options = props.hostPromptCacheTtl;
    if (!options || !actionsAvailable() || !serverCanAdminister(props.server, "prompt-cache-ttl-v1")) return undefined;
    return {
      ...options,
      serverId: props.server.id,
      appliesToPi: local() || serverCanAdminister(props.server, "prompt-cache-ttl-pi-v1"),
      compaction: local() || serverCanAdminister(props.server, "cache-expiry-compaction-v1"),
    };
  }
  function claudeUserSetupSource(): ProviderClaudeUserSetupSource | undefined {
    const options = props.claudeUserSetup;
    if (!options || !actionsAvailable() || !serverCanAdminister(props.server, "claude-user-setup-v1")) return undefined;
    return { ...options, serverId: props.server.id, remote: !local() };
  }
  function claudeCompactWindowSource(): ProviderClaudeCompactWindowSource | undefined {
    const options = props.claudeCompactWindow;
    if (!options || !actionsAvailable() || !serverCanAdminister(props.server, "claude-compact-window-v1"))
      return undefined;
    return { ...options, serverId: props.server.id };
  }
  function providerEnvironmentSource(): ProviderEnvironmentSource | undefined {
    const options = props.providerEnvironment;
    if (!options || !actionsAvailable() || !serverCanAdminister(props.server, "provider-environment-v1"))
      return undefined;
    return { ...options, serverId: props.server.id };
  }
  function modelVisibilitySource(): ProviderModelVisibilitySource | undefined {
    const options = props.hostModelVisibility;
    if (!options || !actionsAvailable() || !serverCanAdminister(props.server, "model-visibility-v1")) return undefined;
    return { ...options, serverId: props.server.id };
  }
  function hostDefaultProviderSource(): HostDefaultProviderSource | undefined {
    const options = props.hostDefaultProvider;
    if (!options || local() || !actionsAvailable() || !serverCanAdminister(props.server, "provider-default-v1"))
      return undefined;
    return { ...options, serverId: props.server.id };
  }
  function personalityOptions(): ServerPersonalityOptions | undefined {
    const options = props.hostPersonality;
    if (!options || !actionsAvailable() || !serverCanAdminister(props.server, "host-personality-v1")) return undefined;
    return options;
  }
  function crmHost(): CrmHost | undefined {
    if (!props.crm || !actionsAvailable() || !serverCanAdminister(props.server, CRM_CAPABILITY)) return undefined;
    return props.crm;
  }
  const availableInitialSection = (): ServerSettingsSection | null =>
    props.initialSection === "updates" && !props.hostUpdate ? null : (props.initialSection ?? null);
  const published = () => (local() ? props.hostStatus?.phase === "online" : props.server.state === "online");

  async function run(key: string, action: () => Promise<void>): Promise<boolean> {
    if (busy()) return false;
    setBusy(key);
    try {
      await action();
      return true;
    } catch (error) {
      actionToast.error(t("server.settings.actionFailedTitle"), {
        ...{
          description: errorMessage(error, t("server.settings.actionFailed")),
        },
        report: { operation: "settings", source: "action", cause_code: classifyFailure(error) },
      });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const host: ServerSettingsSectionHost = {
    props,
    local,
    configured,
    published,
    actionsAvailable,
    menuMount: modalElement,
    busy,
    run,
    showCopyError() {
      actionToast.error(t("server.settings.copyFailedTitle"), {
        ...{ description: t("server.settings.copyFailed") },
        report: { operation: "settings", source: "action", cause_code: "unknown" },
      });
    },
  };
  const general = createServerGeneralSection(host);
  const roles = createServerRolesSection(host, () => shows("roles") || shows("members"));
  const audit = createServerAuditSection(host, () => shows("audit"));
  const agents = createServerAgentsSection(host, () => shows("agents"));
  const memory = createServerMemorySection(host);

  const sectionSupported = (value: ServerSettingsSection): boolean => {
    switch (value) {
      case "general":
      case "members":
        return true;
      case "personality":
        return Boolean(personalityOptions());
      case "agents":
        return agents.available();
      case "memory":
        return memory.available();
      case "vault":
        return Boolean(props.vault);
      case "roles":
        return roles.available();
      case "audit":
        return audit.available();
      case "desktop":
        return remoteDesktopSection();
      case "storage":
        return Boolean(props.storage);
      case "sites":
        return Boolean(props.hostedSites);
      case "providers":
        return Boolean(props.providers || props.onSwitchToManageProviders);
      case "updates":
        return Boolean(props.hostUpdate);
      case "import":
        return Boolean(props.agentImport);
      case "transfer":
        return Boolean(props.instanceTransfer);
      case "routines":
        return Boolean(props.routineFeed);
      case "browser-profiles":
        return Boolean(props.browserProfiles);
      case "experimental":
        return Boolean(crmHost());
    }
  };
  const sectionMatches = (value: ServerSettingsSection): boolean => {
    const needle = props.sectionQuery?.trim().toLocaleLowerCase();
    if (!needle) return true;
    const { title, description } = SERVER_SECTIONS[value];
    const names = value === "providers" ? PROVIDER_SEARCH_NAMES : [];
    return [...[title, description, ...(SERVER_SECTION_ROWS[value] ?? [])].map((key) => t(key)), ...names].some(
      (words) => words.toLocaleLowerCase().includes(needle),
    );
  };
  const matchingSections = createMemo(() =>
    SERVER_NAV_SECTIONS.filter((item) => sectionSupported(item.value) && sectionMatches(item.value)),
  );
  const navSections = createMemo(() =>
    SERVER_NAV_SECTIONS.filter(
      (item) => matchingSections().includes(item) || (item.value === section() && sectionSupported(item.value)),
    ),
  );
  const marketplaceAppsMatches = () => {
    const needle = props.sectionQuery?.trim().toLocaleLowerCase();
    if (!needle || !props.onOpenMarketplaceApps) return false;
    return t("app.settingsPage.marketplaceApps").toLocaleLowerCase().includes(needle);
  };
  let handledOpenFirstRequest = untrack(() => props.openFirstSectionRequest ?? 0);
  createEffect(
    () => props.openFirstSectionRequest ?? 0,
    (request) => {
      if (request === handledOpenFirstRequest) return;
      handledOpenFirstRequest = request;
      const first = untrack(matchingSections)[0];
      if (first) openSection(first.value);
      else if (untrack(marketplaceAppsMatches)) untrack(() => props.onOpenMarketplaceApps?.());
      else return;
      untrack(() => props.onFirstSectionOpened?.());
    },
  );
  const searchStatus = () => {
    if (!props.sectionQuery?.trim()) return "";
    const count = matchingSections().length + (marketplaceAppsMatches() ? 1 : 0);
    return count > 0 ? t("app.settingsPage.resultCount", { count }) : t("app.settingsPage.noResults");
  };
  const members = createServerMembersSection(
    host,
    {
      onSetUpDesktop: () => openSection("desktop"),
      saveIdentityDraft: general.saveIdentityDraft,
    },
    roles,
  );
  const companySignIn = createServerCompanySignInSection(
    host,
    () => props.companySignIn,
    () => props.onDownloadDesktopApp,
    () => props.open && shows("members"),
  );
  const ownerTransfer = createServerOwnerTransferSection(
    host,
    () => props.ownerTransfer,
    () => props.open && shows("members"),
  );
  const hostedSites = createSettingsHostedSitesStore(
    {
      get open() {
        return props.open;
      },
      get serverId() {
        return props.server.id;
      },
      get hostedSitesApi() {
        return props.hostedSites?.api;
      },
      get trackDelete() {
        return props.hostedSites?.trackDelete;
      },
    },
    () => shows("sites"),
  );

  createEffect(
    () => ({ element: modalElement(), height: toastHeight() }),
    ({ element, height }) => {
      element?.style.setProperty("--settings-modal-floating-space", `${height}px`);
    },
  );
  function measureToast(element: HTMLElement): void {
    const observer = new ResizeObserver(() => setToastHeight(element.offsetHeight));
    observer.observe(element);
    setToastHeight(element.offsetHeight);
    onCleanup(() => {
      observer.disconnect();
      setToastHeight(0);
    });
  }
  const saveBarDocked = () => shows("general") && general.identityDirty();

  createEffect(
    () => ({
      open: props.open,
      id: props.server.id,
      name: props.server.kind === "local" && !props.hostStatus?.configured ? "" : props.server.name,
      logoUrl: props.server.logoUrl,
      editing: general.editing(),
    }),
    ({ open, id, name, logoUrl, editing }) => {
      if (!open) return;
      if (syncedServerId !== id) {
        syncedServerId = id;
        setSection(untrack(availableInitialSection) ?? "general");
        general.resetForServer();
        members.resetForServer();
        companySignIn.resetForServer();
        ownerTransfer.resetForServer();
        roles.resetForServer();
        audit.resetForServer();
        agents.resetForServer();
      }
      if (!editing) general.syncFromServer(name, logoUrl);
    },
  );

  createEffect(
    () => section() === "roles" && !roles.available(),
    (gone) => {
      if (gone) setSection("members");
    },
  );

  createEffect(
    () => section() === "audit" && !audit.available(),
    (gone) => {
      if (gone) setSection("members");
    },
  );

  createEffect(
    () => section() === "agents" && !agents.available(),
    (gone) => {
      if (gone) setSection("general");
    },
  );

  createEffect(
    () => section() === "memory" && !memory.available(),
    (gone) => {
      if (gone) setSection("general");
    },
  );

  createEffect(
    () => section() === "vault" && !props.vault,
    (gone) => {
      if (gone) setSection("general");
    },
  );

  const gatheredDetail = createMemo(() => {
    const parts = view()?.parts();
    return parts ? (parts.find((part) => detailOf(part.panel))?.panel ?? "") : null;
  });
  createEffect(gatheredDetail, (detailed, before) => {
    if (!detailed) return;
    if (typeof before === "string") {
      const item = SERVER_NAV_SECTIONS.find((entry) => entry.value === detailed);
      if (item) openSection(item.value);
      return;
    }
    untrack(() => {
      for (const part of view()?.parts() ?? []) detailOf(part.panel)?.back();
    });
  });

  const requestedSection = createMemo(() => (props.open ? availableInitialSection() : null));
  createEffect(
    () => ({ requested: requestedSection(), request: props.initialSectionRequest }),
    ({ requested }) => {
      if (requested) setSection(requested);
    },
  );

  createEffect(
    () => props.open && shows("providers") && props.providers?.onShown !== undefined,
    (visible) => {
      if (visible) untrack(() => props.providers?.onShown?.());
    },
  );

  const panel = (value: ServerSettingsSection) => ({
    value,
    title: t(SERVER_SECTIONS[value].title),
    view: view(),
    class: "server-settings-panel",
  });
  const sectionTabsProps = {
    get value() {
      return section();
    },
    orientation: "vertical" as const,
    get activationMode() {
      return view() ? ("manual" as const) : ("automatic" as const);
    },
    onChange(value: string) {
      if (
        value === "general" ||
        value === "personality" ||
        value === "agents" ||
        value === "memory" ||
        value === "vault" ||
        value === "members" ||
        value === "roles" ||
        value === "audit" ||
        value === "desktop" ||
        value === "storage" ||
        value === "sites" ||
        value === "providers" ||
        value === "updates" ||
        value === "import" ||
        value === "transfer" ||
        value === "routines" ||
        value === "browser-profiles" ||
        value === "experimental"
      )
        setSection(value);
    },
  };

  return (
    <Tabs.Root {...sectionTabsProps} class="settings-modal-tabs-root">
      <SettingsDialogShell
        class="server-settings-modal-shell"
        page={props.page}
        open={props.open}
        title={t(SERVER_SECTIONS[section()].title)}
        crumb={crumbDetail()}
        description={t(SERVER_SECTIONS[section()].description)}
        contentKey={`${props.server.id}:${section()}`}
        restoreFocusTarget={props.restoreFocusTarget}
        onContentElement={(element) => setModalElement(element)}
        floatingContent={
          <Show when={props.loadError && (shows("general") || shows("members"))}>
            <Alert
              ref={measureToast}
              class="server-settings-error-toast"
              data-with-save-bar={saveBarDocked() ? "" : undefined}
              tone="danger"
              role="alert"
            >
              <AlertIcon>
                <ShieldCheck />
              </AlertIcon>
              <AlertContent>
                <AlertTitle>{t("server.settings.unavailableTitle")}</AlertTitle>
                <AlertDescription>{props.loadError}</AlertDescription>
              </AlertContent>
              <AlertActions>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  loading={props.loading}
                  onClick={() => void run("retry", props.onRetry)}
                >
                  <RefreshCw aria-hidden="true" />
                  {t("common.retry")}
                </Button>
              </AlertActions>
            </Alert>
          </Show>
        }
        footer={
          <SaveBarDock value={shows("general") && general.identityDirty() ? true : null}>
            {() => (
              <section class="settings-modal-save-bar" aria-label={t("server.settings.unsavedChanges")}>
                <Text variant="caption" tone="muted">
                  {t("server.settings.changesNotSaved")}
                </Text>
                <div class="settings-modal-save-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={Boolean(busy())}
                    onClick={general.resetIdentity}
                  >
                    {t("server.settings.reset")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    loading={busy() === "identity"}
                    loadingLabel={t("common.saving")}
                    disabled={Boolean(busy())}
                    onClick={() => void general.saveIdentity()}
                  >
                    {t("common.save")}
                  </Button>
                </div>
              </section>
            )}
          </SaveBarDock>
        }
        sidebar={
          <>
            <Tabs.List class="settings-modal-nav" aria-label={t("server.settings.sections")}>
              <For each={navSections()}>
                {(item, index) => {
                  const Icon = item.icon;
                  return (
                    <>
                      <Show when={item.group !== navSections()[index() - 1]?.group && item.group}>
                        {(group) => <SettingsNavGroupLabel label={t(group())} />}
                      </Show>
                      <Tabs.Trigger
                        class="settings-modal-nav-item"
                        value={item.value}
                        aria-current={section() === item.value && !view()?.parts() ? "page" : undefined}
                        onClick={() => view()?.onOpen(item.value)}
                      >
                        <Icon aria-hidden="true" />
                        <span>{t(SERVER_SECTIONS[item.value].title)}</span>
                      </Tabs.Trigger>
                    </>
                  );
                }}
              </For>
            </Tabs.List>
            <Show when={marketplaceAppsMatches()}>
              <ul class="settings-page-results" aria-label={t("app.settingsPage.results")}>
                <li>
                  <Button
                    variant="ghost"
                    type="button"
                    class="settings-page-result"
                    onClick={() => props.onOpenMarketplaceApps?.()}
                  >
                    <span class="settings-page-result-section">
                      <Store aria-hidden="true" />
                      {t("marketplace.title")}
                    </span>
                    <span class="settings-page-result-title">{t("app.settingsPage.marketplaceApps")}</span>
                  </Button>
                </li>
              </ul>
            </Show>
            <Show when={matchingSections().length === 0 && !marketplaceAppsMatches()}>
              <p class="settings-page-empty">{t("app.settingsPage.noResults")}</p>
            </Show>
            <span class="sr-only" role="status">
              {searchStatus()}
            </span>
          </>
        }
      >
        <SettingsTabPanel {...panel("general")}>
          <general.Panel />
        </SettingsTabPanel>
        <Show when={memory.available()}>
          <SettingsTabPanel {...panel("memory")}>
            <memory.Panel />
          </SettingsTabPanel>
        </Show>
        <Show when={personalityOptions()}>
          {(options) => (
            <SettingsTabPanel {...panel("personality")}>
              <SettingsSection title={t("server.settings.agents")}>
                <ItemGroup class="settings-modal-card">
                  <ServerPersonalitySetting
                    {...options()}
                    serverId={props.server.id}
                    disabled={Boolean(busy())}
                    menuMount={modalElement()}
                    run={run}
                  />
                </ItemGroup>
              </SettingsSection>
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={agents.available()}>
          <SettingsTabPanel {...panel("agents")}>
            <agents.Panel />
          </SettingsTabPanel>
        </Show>
        <Show when={props.vault}>
          {(vault) => (
            <SettingsTabPanel {...panel("vault")}>
              <ServerVaultPanel {...vault()} menuMount={modalElement()} onDetailChange={setVaultDetail} />
            </SettingsTabPanel>
          )}
        </Show>
        <SettingsTabPanel {...panel("members")}>
          <members.Panel />
          <companySignIn.Panel />
          <ownerTransfer.Panel />
        </SettingsTabPanel>
        <Show when={roles.available()}>
          <SettingsTabPanel {...panel("roles")}>
            <roles.Panel />
          </SettingsTabPanel>
        </Show>
        <Show when={audit.available()}>
          <SettingsTabPanel {...panel("audit")}>
            <audit.Panel />
          </SettingsTabPanel>
        </Show>
        <Show when={remoteDesktopSection()}>
          <SettingsTabPanel {...panel("desktop")}>
            <ServerDesktopPanel
              server={props.server}
              platform={props.platform}
              hostStatus={props.hostStatus}
              menuMount={modalElement()}
            />
          </SettingsTabPanel>
        </Show>
        <Show when={props.storage}>
          {(storage) => (
            <SettingsTabPanel {...panel("storage")}>
              <ServerStoragePanel
                serverId={props.server.id}
                storageGb={hostedPlanStorageGb(props.server)}
                members={props.members}
                {...storage()}
              />
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={props.hostedSites}>
          {(sites) => (
            <SettingsTabPanel {...panel("sites")}>
              <SettingsHostedSitesTab
                store={hostedSites}
                available
                canDelete={serverRoleCanAdminister(props.server)}
                onOpenSite={sites().onOpenSite}
                onSeePlans={sites().onSeePlans}
              />
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={props.providers || props.onSwitchToManageProviders}>
          <SettingsTabPanel {...panel("providers")}>
            <Show
              when={props.providers}
              fallback={
                <Alert>
                  <AlertIcon>
                    <Sparkles />
                  </AlertIcon>
                  <AlertContent>
                    <AlertDescription>
                      {t("server.settings.providersSwitchNote", { name: props.server.name })}
                    </AlertDescription>
                  </AlertContent>
                  <AlertActions>
                    <Button type="button" size="sm" onClick={() => props.onSwitchToManageProviders?.()}>
                      {t("server.settings.providersSwitch")}
                    </Button>
                  </AlertActions>
                </Alert>
              }
            >
              {(providers) => (
                <HostProviderSettingsPanel
                  {...providers()}
                  hostName={hostName()}
                  selectMount={modalElement()}
                  onDetailChange={setProviderDetail}
                  promptCache={promptCacheSource()}
                  claudeUserSetup={claudeUserSetupSource()}
                  claudeCompactWindow={claudeCompactWindowSource()}
                  providerEnvironment={providerEnvironmentSource()}
                  modelVisibility={modelVisibilitySource()}
                  hostDefaultProvider={hostDefaultProviderSource()}
                />
              )}
            </Show>
          </SettingsTabPanel>
        </Show>
        <Show when={props.hostUpdate}>
          {(hostUpdate) => (
            <SettingsTabPanel {...panel("updates")}>
              <ServerUpdatePanel
                {...hostUpdate()}
                serverId={props.server.id}
                hostName={props.server.name}
                actionsAvailable={actionsAvailable()}
              />
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={props.agentImport}>
          {(agentImport) => (
            <SettingsTabPanel {...panel("import")}>
              <Show when={props.server.id} keyed>
                {(serverId) => (
                  <ServerImportPanel
                    serverId={serverId}
                    {...agentImport()}
                    hermes={hermesFolderPlace()}
                    onServer={!local()}
                    onOpenTransfer={props.instanceTransfer ? () => openSection("transfer") : undefined}
                    onDetailChange={setImportDetail}
                  />
                )}
              </Show>
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={props.instanceTransfer}>
          {(instanceTransfer) => (
            <SettingsTabPanel {...panel("transfer")}>
              <Show when={props.server.id} keyed>
                {(serverId) => <ServerTransferPanel serverId={serverId} {...instanceTransfer()} />}
              </Show>
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={props.routineFeed}>
          {(routineFeed) => (
            <SettingsTabPanel {...panel("routines")}>
              <ServerRoutineFeedPanel
                {...routineFeed()}
                busy={busy}
                run={run}
                menuMount={modalElement}
                showCopyError={host.showCopyError}
              />
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={props.browserProfiles}>
          {(browserProfiles) => (
            <SettingsTabPanel {...panel("browser-profiles")}>
              <ServerBrowserProfilesPanel {...browserProfiles()} menuMount={modalElement()} />
            </SettingsTabPanel>
          )}
        </Show>
        <Show when={crmHost()}>
          {(crm) => (
            <SettingsTabPanel {...panel("experimental")}>
              <SettingsSection title={t("server.settings.experimentalFeatures")}>
                <ItemGroup class="settings-modal-card">
                  <ServerCrmSetting host={crm()} disabled={Boolean(busy())} run={run} />
                </ItemGroup>
              </SettingsSection>
            </SettingsTabPanel>
          )}
        </Show>
      </SettingsDialogShell>

      <members.ConfirmDialogs />
      <ownerTransfer.Dialogs />
      <general.LeaveDialog />
      <general.RotateKeyDialog />
    </Tabs.Root>
  );
}
