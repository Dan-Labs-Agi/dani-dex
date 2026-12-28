import type { ChatWindowTarget } from "@dani-dex/contracts/ipc";
import { AGENT_NOTIFICATION_LEVELS_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-notification-levels-v1";
import { CONVERSATION_UNREAD_FROM_CAPABILITY } from "@dani-dex/contracts/team-protocol/conversation-unread-from-v1";
import { AGENT_HIDDEN_CAPABILITY } from "@dani-dex/contracts/team-protocol/current";
import { Sidebar } from "@dani-dex/ui/features/sidebar/Sidebar";
import { SidebarChromeExtensionCard } from "@dani-dex/ui/features/sidebar/SidebarChromeExtensionCard";
import { SidebarMobileAppCard } from "@dani-dex/ui/features/sidebar/SidebarMobileAppCard";
import { type SidebarPromoCard, SidebarPromoDeck } from "@dani-dex/ui/features/sidebar/SidebarPromoDeck";
import { sidebarAgentOrder } from "@dani-dex/ui/features/sidebar/sidebar-agent-order";
import { sidebarChannelWaits } from "@dani-dex/ui/features/sidebar/sidebar-agent-states";
import { teamMemberName } from "@dani-dex/ui/features/team/TeamPersonAvatar";
import type { PageRailParts } from "@dani-dex/ui/features/window/PageRail";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createSignal, onSettled, Show } from "solid-js";
import { appPort } from "../../app-port";
import { type ChatHistoryEntry, chatHistoryKeys } from "../../chat-history";
import { useLayout } from "../../layout";
import { DirectConversation } from "../../lazy-views";
import { useNavigation } from "../../navigation";
import { usePlatform } from "../../platform";
import { useAuth } from "../account/account-context";
import { useAgentTasks } from "../agent-tasks/agent-tasks-context";
import { useAgentThreads } from "../agent-threads/agent-threads-context";
import { agentTabToOpen, sidebarAgentThreads } from "../agent-threads/sidebar-agent-threads";
import { useAgentActions } from "../agents/agent-actions";
import { createAgentActivity } from "../agents/agent-activity";
import { useAgents } from "../agents/agents-context";
import { createWorkspaceAway } from "../away/workspace-away";
import { useChannels } from "../channels/channels-context";
import { useConversation } from "../conversation/conversation-context";
import { useConversationController } from "../conversation/conversation-controller-context";
import { useDirectMessages } from "../conversation/direct-messages-context";
import { useServerActions } from "../servers/server-actions";
import { serverRoleCanAdminister } from "../servers/server-capabilities";
import { useServerScope } from "../servers/server-scope";
import { useServerSettings } from "../servers/server-settings";
import { serverUpdateBadge, showServerUpdate } from "../servers/server-update-flow";
import { useServers } from "../servers/servers-context";
import { useSettings } from "../settings/settings-context";
import { usePresence } from "../team/team-context";
import { SidebarUpdateIsland } from "../updates/SidebarUpdateIsland";
import { WorkspacePageRail } from "../window/WorkspacePageRail";
import { useWindowPage } from "../window/window-page-context";
import { DevWorktreeLabel } from "./DevWorktreeLabel";
import { createRunningNow } from "./running-now";
import { createSidebarAlertCards, SidebarAlertCards } from "./SidebarAlertCards";
import { ServerUpgradeOffer } from "./server-upgrade-offer";
import { useSidebar } from "./sidebar-context";

const MOBILE_APP_DISMISSED_STORAGE_KEY = "dani-dex:mobile-app-card-dismissed";
const CHROME_EXTENSION_DISMISSED_STORAGE_KEY = "dani-dex:chrome-extension-card-dismissed";

export function WorkspaceSidebar(props: { peopleEnabled: boolean; oneSidebar: boolean }) {
  const { t } = useText();
  const layout = useLayout();
  const platform = usePlatform();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const serverScope = useServerScope();
  const { activeServer, activeServerId, activeServerSupportsCapability } = useServers();
  const [chatWindows, setChatWindows] = createSignal<ChatWindowTarget[]>([]);
  onSettled(() => {
    const unsubscribe = appPort().onChatWindows(setChatWindows);
    void appPort()
      .getChatWindows()
      .then(setChatWindows)
      .catch(() => undefined);
    return unsubscribe;
  });
  const windowAgentIds = createMemo(
    () => new Set(chatWindows().flatMap((target) => (target.serverId === activeServerId() ? [target.agentId] : []))),
  );
  const { openServerSettings, serverSettingsOpen } = useServerSettings();
  const serverActions = useServerActions();
  const { openMobileInstall, setSkillsMarketplaceOpen } = useSettings();
  const {
    agentList,
    agentListConnecting,
    agentListSettled,
    activeAgent,
    agentSetupDraft,
    duplicatingAgentIds,
    openAgentSetup,
    userHiddenAgents,
    userHiddenAgentIds,
    userPausedAgentIds,
    userHiddenAgentsWork,
    mutedAgentIds,
  } = useAgents();
  const {
    editAgent,
    duplicateAgent,
    duplicateSection,
    duplicatingSectionIds,
    deleteAgent,
    setAgentHiddenByUser,
    setAgentMuted,
  } = useAgentActions();
  const muteSupported = () => activeServerSupportsCapability(AGENT_NOTIFICATION_LEVELS_CAPABILITY);
  const hideAllowed = () =>
    activeServerSupportsCapability(AGENT_HIDDEN_CAPABILITY) && serverRoleCanAdminister(activeServer());
  const { agentUnreadReplies, markAgentChatRead, markAgentChatUnread, markAllAgentMessagesRead } = useConversation();
  const { directPeople, teamPresence } = usePresence();
  const { activeDirectMember, activeDirectMemberId, directThreads } = useDirectMessages();
  const { selectAgent, selectDirectMember, setGlobalSearchVisibility, chatHistory } = useNavigation();
  const agentTasks = useAgentTasks();
  const agentThreads = useAgentThreads();
  const conversationPanels = useConversationController();
  const unreadAgentIds = createMemo(
    () => new Set(agentList().flatMap((agent) => ((agentUnreadReplies()[agent.id] ?? 0) > 0 ? [agent.id] : []))),
  );
  const newAgentThread = () =>
    agentTasks.available() && !platform.chatWindow
      ? (agentId: string) => {
          if (selectAgent(agentId)) agentThreads.startNew(agentId);
        }
      : undefined;
  const backTarget = (): { name: string } | null => {
    const pageBack = chatHistory.pageBack();
    if (pageBack) return { name: pageBack.name };
    return chatName(chatHistory.chatUnderPage() ?? chatHistory.previous());
  };
  const chatName = (entry: ChatHistoryEntry | undefined): { name: string } | null => {
    if (!entry) return null;
    if (entry.kind === "agent") return { name: agentList().find((agent) => agent.id === entry.id)?.name ?? "" };
    if (entry.kind === "channel") {
      return { name: channels.state.channels.find((channel) => channel.id === entry.id)?.name ?? "" };
    }
    const member = directPeople().find((person) => person.id === entry.id);
    return { name: member ? teamMemberName(member) : "" };
  };
  const {
    sidebarLayout,
    collapsedSidebarSectionIds,
    mutateSidebarLayout,
    toggleSidebarSection,
    sidebarTabIds,
    setSidebarTabIds,
    pinnedSidebarItems,
    sidebarPeopleOrder,
    pinSidebarItem,
    unpinSidebarItem,
    reorderPinnedSidebarItems,
    reorderSidebarPeople,
  } = useSidebar();
  const [, setMobileAppDismissed] = createSignal(
    window.localStorage.getItem(MOBILE_APP_DISMISSED_STORAGE_KEY) === "true",
  );
  const mobileAppCrew = createMemo(() =>
    sidebarAgentOrder(agentList(), {
      layout: sidebarLayout(),
      pinnedItems: pinnedSidebarItems(),
      hiddenAgentIds: userHiddenAgentIds(),
    }).filter((agent) => !userHiddenAgentIds().has(agent.id)),
  );
  const [chromeExtensionDismissed, setChromeExtensionDismissed] = createSignal(
    window.localStorage.getItem(CHROME_EXTENSION_DISMISSED_STORAGE_KEY) === "true",
  );
  const { centralAuth } = useAuth();
  const chromeExtensionCard: SidebarPromoCard = {
    id: "chrome-extension",
    get label() {
      return t("sidebar.chromeExtension.title");
    },
    content: () => (
      <SidebarChromeExtensionCard
        agents={mobileAppCrew()}
        onAdd={() => void appPort().openExternal("chrome-extension")}
        onDismiss={() => {
          window.localStorage.setItem(CHROME_EXTENSION_DISMISSED_STORAGE_KEY, "true");
          setChromeExtensionDismissed(true);
        }}
      />
    ),
  };
  const mobileAppPromoCard: SidebarPromoCard = {
    id: "mobile-app",
    get label() {
      return t("sidebar.mobileApp.pocketTitle");
    },
    content: () => (
      <SidebarMobileAppCard
        agents={mobileAppCrew()}
        onInstall={(phone) => openMobileInstall(phone)}
        onDismiss={() => {
          window.localStorage.setItem(MOBILE_APP_DISMISSED_STORAGE_KEY, "true");
          setMobileAppDismissed(true);
        }}
      />
    ),
  };
  const chromeExtensionCardShown = createMemo(
    () => centralAuth().status === "signed_in" && !chromeExtensionDismissed(),
  );
  // The Chrome extension promo and the mobile-app promo are off: they sit in the sidebar on every screen and
  // read as advertisements next to the agent list. The cards, their dismissal state and their strings stay
  // wired, so turning one back on is this flag rather than re-implementing it.
  const SIDEBAR_PROMOS = false;
  const promoCards = createMemo<SidebarPromoCard[]>(() =>
    SIDEBAR_PROMOS && chromeExtensionCardShown() ? [chromeExtensionCard, mobileAppPromoCard] : [],
  );
  const alertCards = createSidebarAlertCards(activeServer);
  createEffect(serverSettingsOpen, (open, wasOpen) => {
    if (!open && wasOpen) alertCards.refresh();
  });

  const channelsListed = () => channels.supported();
  const sidebarChannels = () =>
    !channels.state.listed && (!serverScope.loaded() || channels.supported()) && serverScope.frameChannels().length > 0
      ? serverScope.frameChannels()
      : channelsListed()
        ? channels.state.channels
        : [];
  const visibleChannels = createMemo(() => sidebarChannels().filter((channel) => !channel.archived));

  const { waits, autopilotRequests, activities, agentStates: sidebarAgentStates, agentMoods } = createAgentActivity();
  const channelWaits = createMemo(() => sidebarChannelWaits({ channels: visibleChannels(), ...waits() }));
  const runningNow = createRunningNow({ channels: visibleChannels, waits, autopilotRequests, activities });
  const away = platform.landingPreview || platform.chatWindow ? () => undefined : createWorkspaceAway(runningNow);
  const activeAgentId = () => (activeDirectMember() || channels.state.selectedId ? "" : (activeAgent()?.id ?? ""));
  const agentChatShown = (agentId: string) => agentId === activeAgentId() && !windowPage.conversationCovered();
  const sideThreads = createMemo(() =>
    platform.chatWindow
      ? undefined
      : sidebarAgentThreads({
          tasks: agentTasks,
          tabs: agentThreads,
          activeAgentId,
          waits,
          openThread: (agentId, threadId) => void selectAgent(agentId, threadId),
          openBeside: (agentId, threadId) => {
            if (selectAgent(agentId)) agentThreads.openBeside(agentId, threadId);
          },
          onNew: newAgentThread(),
        }),
  );

  const sidebar = (pageRail?: PageRailParts) => (
    <Sidebar
      pageRail={pageRail}
      channels={visibleChannels()}
      deletedChannels={sidebarChannels().filter((channel) => channel.archived)}
      activeChannelId={channels.state.selectedId}
      onSelectChannel={(id) => void channels.open(id)}
      onEditChannel={(id) => void channels.editChannel(id)}
      onDeleteChannel={channels.deletionSupported() ? channels.remove : undefined}
      onRestoreChannel={channels.deletionSupported() ? channels.restore : undefined}
      showingArchivedChannels={channelsListed() && channels.state.archived}
      onToggleArchivedChannels={channelsListed() ? channels.toggleArchived : undefined}
      onCreateChannel={channelsListed() ? channels.create : undefined}
      onMarkAllRead={() => {
        void markAllAgentMessagesRead();
        void channels.markAllRead();
      }}
      hasUnread={
        agentList().some((agent) => !userPausedAgentIds().has(agent.id) && (agentUnreadReplies()[agent.id] ?? 0) > 0) ||
        channels.hasUnread()
      }
      serverName={activeServer()?.name ?? t("sidebar.topbar.localServer")}
      onOpenServerSettings={(trigger) => {
        const server = activeServer();
        if (server) openServerSettings(server.id, trigger);
      }}
      chatHistory={{
        back: backTarget(),
        forward: chatName(chatHistory.next()),
        keys: chatHistoryKeys(t),
        onBack: chatHistory.goBack,
        onForward: chatHistory.goForward,
      }}
      serverUpdate={(() => {
        const server = activeServer();
        const badge = server ? serverUpdateBadge(server.id) : null;
        return server && badge ? { ...badge, onOpen: () => void showServerUpdate(server.id) } : undefined;
      })()}
      topbarDetail={<DevWorktreeLabel />}
      serverMenu={
        platform.appInfo()
          ? {
              servers: serverActions.orderedServers(),
              view: layout.serverView(),
              onViewChange: layout.setServerView,
              onSelect: serverActions.select,
              onAdd: serverActions.add,
              onCreateLocal: serverActions.addMenuCreateLocal(),
              onInstallServer: serverActions.addMenuInstallServer(),
              addCreatesServer: serverActions.addCreatesServer(),
              hiddenServers: serverActions.hiddenServers(),
              credits: windowPage.creditsMenu(),
              ...serverActions.callbacks,
            }
          : undefined
      }
      agents={agentList()}
      activeAgentId={activeAgentId()}
      showPeople={props.peopleEnabled}
      people={directPeople()}
      directThreads={directThreads()}
      activeDirectMemberId={activeDirectMemberId()}
      agentStates={sidebarAgentStates()}
      channelWaits={channelWaits()}
      runningNow={runningNow()}
      away={away()}
      channelPreviewsPending={!channels.state.listed}
      agentMoods={agentMoods()}
      layout={sidebarLayout()}
      layoutMutable={activeServerSupportsCapability("sidebar-layout")}
      chatOrder={layout.sidebarChatOrder()}
      onChatOrderChange={layout.setSidebarChatOrder}
      tabIds={sidebarTabIds()}
      onTabIdsChange={setSidebarTabIds}
      foldersSupported={activeServerSupportsCapability("sidebar-folders-v1")}
      collapsedSectionIds={collapsedSidebarSectionIds()}
      onMutateLayout={mutateSidebarLayout}
      sectionDuplicateSupported={
        activeServerSupportsCapability("agent-duplication") && activeServerSupportsCapability("sidebar-layout")
      }
      duplicatingSectionIds={duplicatingSectionIds()}
      onDuplicateSection={duplicateSection}
      onToggleSection={toggleSidebarSection}
      pinnedItems={pinnedSidebarItems()}
      peopleOrder={sidebarPeopleOrder()}
      onPin={pinSidebarItem}
      onUnpin={unpinSidebarItem}
      onReorderPinned={reorderPinnedSidebarItems}
      onReorderPeople={reorderSidebarPeople}
      onSelectAgent={(agentId) =>
        selectAgent(
          agentId,
          agentTabToOpen(
            agentThreads,
            conversationPanels,
            agentId,
            sidebarAgentStates()[agentId],
            agentChatShown(agentId),
          ),
        )
      }
      onSelectPerson={(memberId) => void selectDirectMember(memberId)}
      onPreloadDirectConversation={props.peopleEnabled ? () => void DirectConversation.preload() : undefined}
      onCreateAgent={() => {
        channels.close();
        openAgentSetup();
      }}
      onEditAgent={editAgent}
      duplicateSupported={activeServerSupportsCapability("agent-duplication")}
      duplicatingAgentIds={duplicatingAgentIds()}
      onDuplicateAgent={duplicateAgent}
      onDeleteAgent={deleteAgent}
      userHiddenAgents={userHiddenAgents()}
      userHiddenAgentsWork={userHiddenAgentsWork()}
      unreadAgentIds={unreadAgentIds()}
      onMarkAgentRead={(agentId) => void markAgentChatRead(agentId)}
      onMarkAgentUnread={
        activeServerSupportsCapability(CONVERSATION_UNREAD_FROM_CAPABILITY)
          ? (agentId) => void markAgentChatUnread(agentId)
          : undefined
      }
      mutedAgentIds={muteSupported() ? mutedAgentIds() : undefined}
      onSetAgentMuted={muteSupported() ? (agentId, muted) => void setAgentMuted(agentId, muted) : undefined}
      onHideAgent={hideAllowed() ? (agentId) => void setAgentHiddenByUser(agentId, true) : undefined}
      onRestoreAgent={hideAllowed() ? (agentId) => void setAgentHiddenByUser(agentId, false) : undefined}
      onNewAgentThread={newAgentThread()}
      agentThreads={sideThreads()}
      onOpenAgentWindow={
        platform.landingPreview
          ? undefined
          : (agentId) => void appPort().openChatWindow({ serverId: activeServerId(), agentId })
      }
      windowAgentIds={windowAgentIds()}
      compact={layout.leftPanelCompact()}
      onExpand={layout.expandSidebar}
      onCollapse={() => layout.setSidebarClosed(true)}
      onOpenSearch={() => setGlobalSearchVisibility(true)}
      footer={
        <>
          <SidebarAlertCards
            cards={alertCards}
            serverName={activeServer()?.name ?? ""}
            members={teamPresence().members}
            onOpenStorage={(serverId) => openServerSettings(serverId, null, "storage")}
          />
          <Show when={!platform.landingPreview && !alertCards.shown()}>
            <SidebarPromoDeck cards={promoCards()} />
          </Show>
          <SidebarUpdateIsland />
        </>
      }
      onOpenMarketplace={() => setSkillsMarketplaceOpen(true)}
      agentsConnecting={agentListConnecting()}
      emptyAction={
        agentList().length === 0 && agentListSettled()
          ? {
              label: t("sidebar.empty.firstAgent"),
              avatarSeed: agentSetupDraft().avatarSeed,
              avatarHue: agentSetupDraft().avatarHue,
              avatarColor: agentSetupDraft().avatarColor ?? null,
              onSelect: () => {
                channels.close();
                openAgentSetup();
              },
            }
          : undefined
      }
    />
  );

  return (
    <>
      <Show when={props.oneSidebar} fallback={sidebar()}>
        <WorkspacePageRail>{sidebar}</WorkspacePageRail>
      </Show>
      <ServerUpgradeOffer
        billing={appPort().billing}
        card={alertCards.storageCard.card()}
        server={activeServer()}
        blocked={serverSettingsOpen()}
        onFreeUpSpace={(serverId) => openServerSettings(serverId, null, "storage")}
      />
    </>
  );
}
