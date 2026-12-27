import type { AppTextKey } from "@dani-dex/i18n";
import { type CreditsMenu, createCreditsSummary } from "@dani-dex/ui/features/credits/credits-store";
import type { SettingsPageBack, SettingsPagePlacement } from "@dani-dex/ui/features/settings/SettingsDialogShell";
import { createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js";
import { appPort } from "../../app-port";
import { createSimpleContext } from "../../simple-context";
import { useAuth } from "../account/account-context";
import { useServerSettings } from "../servers/server-settings";
import type { ServerSettingsSection } from "../servers/server-settings-sections";
import { useServers } from "../servers/servers-context";
import { useSettings } from "../settings/settings-context";
import type { SettingsTab } from "../settings/settings-tabs";
import type { SettingsTaskId } from "../settings/settings-tasks";
import { useUsage } from "../usage/usage-context";

export type WindowPage =
  | "agents"
  | "tasks"
  | "schedule"
  | "workflows"
  | "library"
  | "crm"
  | "marketplace"
  | "settings"
  | "server-settings"
  | "credits"
  | "pricing";

type WindowPageKind = "agents" | "settings" | "titled";

export function windowPageKind(page: WindowPage): WindowPageKind {
  if (page === "settings" || page === "server-settings") return "settings";
  return page === "agents" || page === "tasks" ? "agents" : "titled";
}

const CARD_TITLES: ReadonlyMap<WindowPage, AppTextKey> = new Map<WindowPage, AppTextKey>([
  ["settings", "app.settingsPage.title"],
  ["server-settings", "server.rail.settings"],
  ["marketplace", "marketplace.title"],
]);

export function windowPageIsCard(page: WindowPage): boolean {
  return CARD_TITLES.has(page);
}

export function windowPageCardTitle(page: WindowPage): AppTextKey | undefined {
  return CARD_TITLES.get(page);
}

export interface PricingPagePlacement {
  mount: () => HTMLElement | undefined;
  open: (leave: () => void) => void;
  close: () => void;
}

export type SettingsKind = "personal" | "server";

export interface SettingsView {
  place: SettingsKind;
  kind: "home" | "all" | "page" | "task";
  tab?: SettingsTab | undefined;
  section?: ServerSettingsSection | undefined;
  serverId?: string | null | undefined;
  task?: SettingsTaskId | undefined;
  row?: string | undefined;
  usageOf?: { serverId: string; agentId: string } | undefined;
  query?: string | undefined;
  listTop?: number | undefined;
  from?: SettingsView | undefined;
}

const context = createSimpleContext({
  name: "WindowPageProvider",
  init: () => {
    const settings = useSettings();
    const serverSettings = useServerSettings();
    const usage = useUsage();
    const { servers, activeServerId, hostStatus } = useServers();
    const { signedInAccount } = useAuth();
    const credits = createCreditsSummary(
      () => appPort().credits,
      () => signedInAccount()?.id ?? null,
    );
    onCleanup(
      appPort().agent.onScopedEvent(({ event }) => {
        if (event.type === "openbot-credits-changed") credits.refresh();
      }),
    );
    const [settingsMounts, setSettingsMounts] = createSignal<SettingsPagePlacement | undefined>();
    const [settingsView, setSettingsView] = createSignal<SettingsView>({ place: "personal", kind: "home" });

    const [pricingLeave, setPricingLeave] = createSignal<(() => void) | null>(null);
    const [pricingMount, setPricingMount] = createSignal<HTMLElement | undefined>();
    function leavePricing() {
      const leave = untrack(pricingLeave);
      if (!leave) return;
      setPricingLeave(null);
      setPricingMount(undefined);
      leave();
    }
    const [creditsOpen, setCreditsOpen] = createSignal<{ serverId: string | null } | null>(null);
    function closeCredits() {
      if (untrack(creditsOpen)) setCreditsOpen(null);
    }
    const pricing: PricingPagePlacement = {
      mount: pricingMount,
      open: (leave) => {
        closeCredits();
        setPricingLeave(() => leave);
      },
      close: () => {
        setPricingLeave(null);
        setPricingMount(undefined);
      },
    };

    const basePage = createMemo<WindowPage>(() => {
      if (serverSettings.serverSettingsOpen()) return "server-settings";
      if (settings.appSettingsOpen()) return "settings";
      if (settings.skillsMarketplaceOpen()) return "marketplace";
      return usage.state.serverId ? usage.state.view : "agents";
    });
    const page = createMemo<WindowPage>(() => {
      if (pricingLeave()) return "pricing";
      return creditsOpen() ? "credits" : basePage();
    });

    createEffect(basePage, (_next, previous) => {
      if (previous !== undefined) leavePricing();
    });

    let wantedView: SettingsView | null = null;
    let openedRowNonce = 0;
    createEffect(settings.appSettingsOpenRequest, (request, previous) => {
      if (previous === undefined || request === previous) return;
      const tab = untrack(settings.appSettingsTab);
      const asked = untrack(settings.appSettingRowRequest);
      const row = asked && asked.tab === tab && asked.nonce !== openedRowNonce ? asked.anchor : undefined;
      if (asked) openedRowNonce = asked.nonce;
      setSettingsView(
        wantedView ?? (tab ? { place: "personal", kind: "page", tab, row } : { place: "personal", kind: "home" }),
      );
      wantedView = null;
      leavePricing();
      closeCredits();
      usage.dismissUsage();
      if (untrack(settings.skillsMarketplaceOpen)) settings.setSkillsMarketplaceOpen(false);
      if (untrack(serverSettings.serverSettingsOpen)) serverSettings.setServerSettingsOpen(false);
    });

    createEffect(serverSettings.serverSettingsOpenRequest, (request, previous) => {
      if (previous === undefined || request === previous) return;
      const section = untrack(serverSettings.serverSettingsSection);
      setSettingsView(
        wantedView ?? (section ? { place: "server", kind: "page", section } : { place: "server", kind: "all" }),
      );
      wantedView = null;
      leavePricing();
      closeCredits();
      usage.dismissUsage();
      if (untrack(settings.skillsMarketplaceOpen)) settings.setSkillsMarketplaceOpen(false);
      if (untrack(settings.appSettingsOpen)) settings.setAppSettingsOpen(false);
    });

    createEffect(
      () => usage.state.serverId,
      (serverId) => {
        if (!serverId) return;
        closeCredits();
        if (untrack(settings.appSettingsOpen)) settings.setAppSettingsOpen(false);
        if (untrack(serverSettings.serverSettingsOpen)) serverSettings.setServerSettingsOpen(false);
        if (untrack(settings.skillsMarketplaceOpen)) settings.setSkillsMarketplaceOpen(false);
      },
    );

    let marketplaceOverTasks = false;
    createEffect(settings.skillsMarketplaceOpen, (open) => {
      if (!open) return;
      marketplaceOverTasks = untrack(() => usage.state.serverId !== null && usage.state.view === "tasks");
      closeCredits();
      usage.dismissUsage();
      if (untrack(settings.appSettingsOpen)) settings.setAppSettingsOpen(false);
      if (untrack(serverSettings.serverSettingsOpen)) serverSettings.setServerSettingsOpen(false);
    });

    createEffect(activeServerId, (serverId, previous) => {
      if (previous === undefined || serverId === previous || !serverId) return;
      if (untrack(serverSettings.serverSettingsOpen)) untrack(() => serverSettings.openServerSettings(serverId, null));
    });

    const [personalBack, setPersonalBack] = createSignal<SettingsPageBack | null>(null);
    const [serverBack, setServerBack] = createSignal<SettingsPageBack | null>(null);
    const placementFor = (kind: SettingsKind) =>
      createMemo<SettingsPagePlacement | undefined>(() => {
        const mounts = settingsMounts();
        if (!mounts || page() !== (kind === "personal" ? "settings" : "server-settings")) return undefined;
        return { ...mounts, onBack: (back) => (kind === "personal" ? setPersonalBack(back) : setServerBack(back)) };
      });
    const placements = { personal: placementFor("personal"), server: placementFor("server") };

    function settingsPlacement(kind: SettingsKind): SettingsPagePlacement | undefined {
      return placements[kind]();
    }

    function pageBack(): SettingsPageBack | null {
      if (page() === "settings") return personalBack();
      return page() === "server-settings" ? serverBack() : null;
    }

    function showSettingsView(view: SettingsView): void {
      if (view.place === "personal") {
        wantedView = view;
        const restore = untrack(serverSettings.serverSettingsOpen)
          ? serverSettings.serverSettingsRestoreTarget()
          : settings.appSettingsRestoreTarget();
        settings.openAppSettings(restore, view.tab);
      } else {
        const open = untrack(serverSettings.serverSettingsOpen);
        const shownId = open ? untrack(serverSettings.serverSettingsTargetId) : null;
        const wantedId = untrack(servers).find(({ id }) => id === view.serverId)?.id;
        const serverId = wantedId ?? shownId ?? untrack(activeServerId);
        if (!serverId) return;
        wantedView = view;
        if (serverId === shownId) serverSettings.showServerSection(view.section ?? null);
        else {
          const restore = open ? serverSettings.serverSettingsRestoreTarget() : settings.appSettingsRestoreTarget();
          serverSettings.openServerSettings(serverId, restore, view.section ?? null);
        }
      }
    }

    function openCredits(serverId: string | null) {
      leavePricing();
      usage.dismissUsage();
      if (untrack(settings.appSettingsOpen)) settings.setAppSettingsOpen(false);
      if (untrack(serverSettings.serverSettingsOpen)) serverSettings.setServerSettingsOpen(false);
      if (untrack(settings.skillsMarketplaceOpen)) settings.setSkillsMarketplaceOpen(false);
      setCreditsOpen({ serverId });
    }

    function showAgents() {
      leavePricing();
      closeCredits();
      settings.setAppSettingsOpen(false);
      serverSettings.setServerSettingsOpen(false);
      settings.setSkillsMarketplaceOpen(false);
      usage.dismissUsage();
    }

    function openTasks(source: HTMLElement | null) {
      leavePricing();
      const serverId = activeServerId();
      if (serverId) usage.openTasks(serverId, source);
    }

    return {
      page,
      conversationCovered: () => page() !== "agents",
      setSettingsMounts,
      settingsPlacement,
      settingsView,
      showSettingsView,
      pageBack,
      pricing,
      setPricingMount: (element: HTMLElement | undefined) => setPricingMount(element),
      leavePricing,
      creditsServerId: () => creditsOpen()?.serverId ?? null,
      creditsAvailable: credits.available,
      adoptCredits: credits.adopt,
      creditsMenu: (): CreditsMenu => ({
        state: credits.state(),
        localServerId: hostStatus().serverId,
        onOpen: openCredits,
        onRefresh: credits.refresh,
      }),
      openCredits,
      closeCredits,
      showAgents,
      closePage() {
        const backToTasks = marketplaceOverTasks && page() === "marketplace";
        showAgents();
        if (backToTasks) openTasks(null);
      },
      openTasks,
      openSchedule(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openSchedule(serverId, source);
      },
      openWorkflows(source: HTMLElement | null, workflow?: { serverId: string; workflowId: string }) {
        leavePricing();
        const serverId = workflow?.serverId ?? activeServerId();
        if (serverId) usage.openWorkflows(serverId, source, workflow?.workflowId);
      },
      openUsage(source: HTMLElement | null, agentId?: string) {
        const usageOf = agentId === undefined ? undefined : { serverId: activeServerId(), agentId };
        wantedView = { place: "personal", kind: "page", tab: "usage", usageOf };
        settings.openAppSettings(source, "usage");
      },
      openLibrary(source: HTMLElement | null) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openLibrary(serverId, source);
      },
      openCrm(source: HTMLElement | null, connectors = false) {
        leavePricing();
        const serverId = activeServerId();
        if (serverId) usage.openCrm(serverId, source, connectors);
      },
      openSettings(source: HTMLElement | null) {
        leavePricing();
        settings.openAppSettings(source);
      },
    };
  },
});

export const WindowPageProvider = context.provider;
export const useWindowPage = context.use;
