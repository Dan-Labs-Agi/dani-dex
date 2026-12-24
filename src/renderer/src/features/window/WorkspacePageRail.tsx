import { isUpdateActivePhase } from "@dani-dex/contracts/ipc";
import { AGENT_TASKS_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-tasks-v1";
import { CRM_CAPABILITY } from "@dani-dex/contracts/team-protocol/crm-v1";
import { creditsRailWallet } from "@dani-dex/ui/features/credits/credits-store";
import { RailMoveCreditsDialog } from "@dani-dex/ui/features/credits/MoveCreditsDialog";
import { ServerMenu } from "@dani-dex/ui/features/servers/ServerMenu";
import { fixedShortcutChords, shortcutText } from "@dani-dex/ui/features/settings/keyboard-shortcuts";
import { HelpMenu } from "@dani-dex/ui/features/updates/HelpMenu";
import { PageRail, type PageRailPage, type PageRailProps } from "@dani-dex/ui/features/window/PageRail";
import { useText } from "@dani-dex/ui/text";
import { createSignal, Show } from "solid-js";
import { appPort } from "../../app-port";
import { shortcutEnvironment } from "../../keyboard-shortcut-preference";
import { useLayout } from "../../layout";
import { WorkflowsPage } from "../../lazy-views";
import { usePlatform } from "../../platform";
import { useAuth } from "../account/account-context";
import { useCreditModels } from "../credits/credits-context";
import { useCustomAgents } from "../custom-agents/custom-agents-context";
import { serverHasStorage } from "../files/storage-usage";
import { createCreditAgentsRail } from "../servers/credit-agents-rail";
import { openCreditPrices } from "../servers/credit-prices";
import { useServerActions } from "../servers/server-actions";
import {
  activeServerHasProviderSettings,
  serverCanAdminister,
  serverSupportsCapability,
} from "../servers/server-capabilities";
import { useServerSettings } from "../servers/server-settings";
import { useServers } from "../servers/servers-context";
import { useSettings } from "../settings/settings-context";
import { useUpdates } from "../updates/updates-context";
import { useWhatsNew } from "../updates/whats-new-context";
import { usePlanLimitRows } from "../usage/plan-limit-rows";
import { useUsage } from "../usage/usage-context";
import { createWorkflowMediaCredits } from "../workflows/workflow-media-credits";
import { desktopMediaCredits } from "../workflows/workflows-port";
import { createRailHelp } from "./RailHelpMenu";
import { useWindowPage } from "./window-page-context";

export function WorkspacePageRail(props: { hidden?: boolean; children?: PageRailProps["children"] }) {
  const text = useText();
  const windowPage = useWindowPage();
  const { openAppSettings, setSkillsMarketplaceOpen, setPendingPluginSlug, setPendingPluginConnect } = useSettings();
  const usage = useUsage();
  const usageRows = usePlanLimitRows();
  const creditModels = useCreditModels();
  const updates = useUpdates();
  const layout = useLayout();
  const whatsNew = useWhatsNew();
  const { activeServer } = useServers();
  const platform = usePlatform();
  const serverActions = useServerActions();
  const { openServerSettings, serverSettingsTarget, serverSettingsShownSection } = useServerSettings();
  const auth = useAuth();
  const help = createRailHelp({
    get version() {
      return whatsNew.state.version;
    },
    onOpenWhatsNew: whatsNew.reopen,
    onOpenLink: (destination) => void appPort().openExternal(destination),
    onOpenUrl: appPort().openUrl,
  });
  const settingsKeys = () => {
    const environment = shortcutEnvironment();
    const [keys] = fixedShortcutChords("openSettings", environment);
    return keys && shortcutText(keys, environment.platform, text.t);
  };
  const accountMenu = () => {
    const account = auth.visibleSignedInAccount();
    if (!account) return undefined;
    return {
      account,
      help,
      settingsKeys: settingsKeys(),
      onSignOut: platform.landingPreview ? undefined : auth.logoutCentralAccount,
    };
  };
  const logo = () => {
    const info = platform.appInfo();
    return info && info.platform !== "darwin" ? { variant: info.variant } : undefined;
  };
  const mediaCredits = createWorkflowMediaCredits(
    () => (windowPage.page() === "workflows" ? usage.state.serverId : null),
    desktopMediaCredits,
  );
  const { customAgentUsage } = useCustomAgents();
  const localAgentUsage = () => (activeServer()?.kind === "local" ? customAgentUsage() : []);
  const updateNotice = () => {
    const phase = updates.status().phase;
    if (!layout.leftPanelCompact() || !isUpdateActivePhase(phase)) return undefined;
    return text.t(phase === "ready" || phase === "installing" ? "account.update.ready" : "account.update.available");
  };
  const tasksAvailable = () => {
    const server = activeServer();
    return !server || server.kind === "local" || serverSupportsCapability(server, AGENT_TASKS_CAPABILITY);
  };
  const openProviders = () => {
    const server = activeServer();
    if (!server || !activeServerHasProviderSettings(server)) return undefined;
    return (button: HTMLElement) => openServerSettings(server.id, button, "providers");
  };
  const crmShown = () => serverCanAdminister(activeServer(), CRM_CAPABILITY) && usage.crmEnabled() === true;
  function crmRailAction(): ((button: HTMLElement) => void) | undefined {
    return crmShown() ? windowPage.openCrm : undefined;
  }
  const creditWallet = () => {
    const menu = windowPage.creditsMenu();
    return creditsRailWallet(menu.state, activeServer() ?? null, menu.localServerId);
  };
  const [movingCredits, setMovingCredits] = createSignal(false);
  function creditsRailAction(): (() => void) | undefined {
    return windowPage.creditsAvailable() ? () => windowPage.openCredits(creditWallet()?.serverId ?? null) : undefined;
  }
  function creditMoveAction(): (() => void) | undefined {
    return creditWallet()?.movable ? () => setMovingCredits(true) : undefined;
  }
  const creditAgents = createCreditAgentsRail({
    server: activeServer,
    shown: () => windowPage.creditsAvailable(),
    calls: window.daniDex.hostAdmin,
    asks: {
      readMuted: (serverId) => window.daniDex.agent.readCreditsAskMuted(serverId),
      setMuted: (muted, serverId) => window.daniDex.agent.setCreditsAskMuted({ muted }, serverId),
    },
  });
  function crmConnectorsAction(): ((button: HTMLElement) => void) | undefined {
    if (!crmShown()) return undefined;
    return (button) => windowPage.openCrm(button, true);
  }
  const current = (): PageRailPage | null => {
    const page = windowPage.page();
    if (page === "agents") return "agents";
    if (page === "settings" && windowPage.settingsView().tab === "usage") return "usage";
    if (page === "server-settings") {
      const providers =
        serverSettingsShownSection() === "providers" && serverSettingsTarget()?.id === activeServer()?.id;
      return providers ? "providers" : null;
    }
    return page === "pricing" ? null : page;
  };
  return (
    <>
      <PageRail
        hidden={props.hidden === true}
        names={layout.railNames()}
        usageRows={usageRows()}
        current={current()}
        pinned={layout.railPinned()}
        onPinChange={layout.setRailPinned}
        customAgentUsage={localAgentUsage()}
        mediaCredits={mediaCredits()}
        creditModels={creditModels()}
        onMediaCredits={(provider) => {
          windowPage.leavePricing();
          setPendingPluginConnect(false);
          setPendingPluginSlug(provider);
          setSkillsMarketplaceOpen(true);
        }}
        onAgents={() => windowPage.showAgents()}
        onWorkflows={() => windowPage.openWorkflows(null)}
        onPreloadWorkflows={() => void WorkflowsPage.preload()}
        onSchedule={windowPage.openSchedule}
        onTasks={tasksAvailable() ? windowPage.openTasks : undefined}
        onUsage={windowPage.openUsage}
        onLibrary={serverHasStorage(activeServer()) ? windowPage.openLibrary : undefined}
        onProviders={openProviders()}
        onCrm={crmRailAction()}
        onCrmConnectors={crmConnectorsAction()}
        onCredits={creditsRailAction()}
        creditBalance={creditWallet()?.balance}
        creditWelcome={creditWallet()?.welcome}
        creditWalletName={creditWallet()?.name}
        onCreditMove={creditMoveAction()}
        onCreditPrices={() => openCreditPrices(appPort().openUrl)}
        creditAgents={creditAgents.agents()}
        onCreditAgentsChange={creditAgents.change()}
        creditAsk={creditAgents.ask()}
        onCreditAskChange={creditAgents.changeAsk()}
        hiddenItems={layout.railHidden()}
        onHiddenChange={layout.setRailHidden}
        onMarketplace={() => {
          windowPage.leavePricing();
          setSkillsMarketplaceOpen(true);
        }}
        onSettings={(button) => (updateNotice() ? openAppSettings(button, "updates") : windowPage.openSettings(button))}
        settingsNotice={updateNotice()}
        logo={logo()}
        server={
          <Show when={platform.appInfo()}>
            <ServerMenu
              rail
              serverName={activeServer()?.name ?? text.t("sidebar.topbar.localServer")}
              servers={serverActions.orderedServers()}
              view={layout.serverView()}
              onViewChange={layout.setServerView}
              onSelect={serverActions.select}
              onAdd={serverActions.add}
              onCreateLocal={serverActions.addMenuCreateLocal()}
              onInstallServer={serverActions.addMenuInstallServer()}
              addCreatesServer={serverActions.addCreatesServer()}
              hiddenServers={serverActions.hiddenServers()}
              credits={windowPage.creditsMenu()}
              {...serverActions.callbacks}
            />
          </Show>
        }
        help={<HelpMenu {...help} creditsHidden={layout.railHidden().includes("credits")} />}
        accountMenu={accountMenu()}
      >
        {props.children}
      </PageRail>
      <Show when={movingCredits() ? creditWallet()?.movable : null}>
        {(wallet) => (
          <RailMoveCreditsDialog
            calls={() => appPort().credits}
            server={wallet()}
            onChange={windowPage.adoptCredits}
            onClose={() => setMovingCredits(false)}
          />
        )}
      </Show>
    </>
  );
}
