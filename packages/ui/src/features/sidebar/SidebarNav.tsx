import { Bot, Button, CheckCheck, ContextMenu, FolderPlus, Hash } from "@dani-dex/ui";
import { Dynamic } from "@solidjs/web";
import { For, type ParentProps, Show } from "solid-js";
import { useText } from "../../text";
import { SidebarChannelRow } from "./SidebarChannelRow";
import { SidebarChatOrderSubmenu } from "./SidebarChatOrderSubmenu";
import { SidebarEmptyState } from "./SidebarEmptyState";
import { SidebarHiddenGroup } from "./SidebarHiddenGroup";
import { SidebarPinnedGroup } from "./SidebarPinnedGroup";
import { SidebarSectionList } from "./SidebarSectionList";
import { SidebarUnreadGroup, SidebarWaitingGroup } from "./SidebarWaitingGroup";
import { SIDEBAR_NO_LIST_FILTER } from "./sidebar-list-filter";
import { useSidebarScope } from "./sidebar-scope";

export function SidebarScroller(props: ParentProps<{ as: "nav" | "div" }>) {
  const {
    draggingKind,
    dropSidebarNativeDrag,
    handleListDragLeave,
    scrollFades,
    setAgentListElement,
    updateSidebarNativeDrag,
  } = useSidebarScope();
  const { t } = useText();
  return (
    <Dynamic
      component={props.as}
      ref={setAgentListElement}
      aria-label={props.as === "nav" ? t("sidebar.nav.label") : undefined}
      class={["agent-list", scrollFades.classes()]}
      style={{ "--agent-list-stuck-height": `${scrollFades.stuckHeight()}px` }}
      data-sidebar-dragging={draggingKind()}
      onDragOver={updateSidebarNativeDrag}
      onDragLeave={handleListDragLeave}
      onDrop={dropSidebarNativeDrag}
      onScroll={scrollFades.measure}
    >
      {props.children}
    </Dynamic>
  );
}

export function SidebarNavItems() {
  const {
    filteredChats,
    orderedPeople,
    layoutMutable,
    listFiltered,
    oneSidebar,
    pending,
    props,
    reorderAnnouncement,
    resolvedPinnedItems,
    scrollFades,
    setListFilter,
    shownPeople,
    startCreateSection,
    unreadChats,
    userHiddenAgentList,
    waitingChats,
  } = useSidebarScope();
  const { t } = useText();
  const noChatShows = () =>
    resolvedPinnedItems().length === 0 &&
    waitingChats().length === 0 &&
    unreadChats().length === 0 &&
    filteredChats().length === 0;
  return (
    <>
      <div ref={scrollFades.watch} class="agent-list-content">
        <Show when={listFiltered() && noChatShows() && (props.showPeople === false || shownPeople().length === 0)}>
          <div class="sidebar-filter-empty">
            <p class="empty-search">{t("sidebar.filter.noMatch")}</p>
            <Button variant="secondary" size="sm" onClick={() => setListFilter(SIDEBAR_NO_LIST_FILTER)}>
              {t("sidebar.filter.clear")}
            </Button>
          </div>
        </Show>
        <Show
          when={
            !listFiltered() &&
            noChatShows() &&
            userHiddenAgentList().length === 0 &&
            (props.showPeople === false || orderedPeople().length === 0) &&
            pending.sectionEditor?.target.kind !== "create"
          }
        >
          <SidebarEmptyState />
        </Show>
        <Show when={oneSidebar()}>
          <SidebarWaitingGroup />
        </Show>
        <SidebarPinnedGroup />
        <Show when={!oneSidebar()}>
          <SidebarWaitingGroup />
        </Show>
        <SidebarUnreadGroup />
        <SidebarSectionList />
        <SidebarHiddenGroup />
        <Show when={props.showingArchivedChannels}>
          <section class="sidebar-chat-group sidebar-section" aria-label={t("sidebar.deletedChannels.title")}>
            <h2 class="sidebar-section-name">{t("sidebar.deletedChannels.title")}</h2>
            <For each={props.deletedChannels} fallback={<p>{t("sidebar.deletedChannels.empty")}</p>}>
              {(channel) => <SidebarChannelRow channel={channel} />}
            </For>
          </section>
        </Show>
        <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {reorderAnnouncement()}
        </span>
      </div>
      <Show
        when={
          props.createSupported !== false ||
          props.onCreateChannel ||
          layoutMutable() ||
          props.onMarkAllRead ||
          props.onChatOrderChange ||
          props.onToggleArchivedChannels
        }
      >
        <ContextMenu.Root modal={false}>
          <ContextMenu.Trigger class="sidebar-list-context-trigger" aria-label={t("sidebar.nav.freeArea")} />
          <ContextMenu.Portal>
            <ContextMenu.Content class="agent-context-menu" aria-label={t("sidebar.nav.actions")}>
              <Show when={props.createSupported !== false}>
                <ContextMenu.Item onSelect={() => props.onCreateAgent()}>
                  <Bot class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("sidebar.new.agent")}</span>
                </ContextMenu.Item>
              </Show>
              <Show when={props.onCreateChannel}>
                <ContextMenu.Item onSelect={() => props.onCreateChannel?.()}>
                  <Hash class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("sidebar.new.channel")}</span>
                </ContextMenu.Item>
              </Show>
              <Show when={layoutMutable()}>
                <ContextMenu.Item onSelectAfterClose={() => startCreateSection()}>
                  <FolderPlus class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("sidebar.new.section")}</span>
                </ContextMenu.Item>
              </Show>
              <Show when={props.onMarkAllRead}>
                <ContextMenu.Item disabled={!props.hasUnread} onSelect={() => props.onMarkAllRead?.()}>
                  <CheckCheck class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("sidebar.markAllRead")}</span>
                </ContextMenu.Item>
              </Show>
              <Show when={props.onChatOrderChange}>
                <SidebarChatOrderSubmenu />
              </Show>
              <Show when={props.onToggleArchivedChannels}>
                <ContextMenu.Item onSelect={() => props.onToggleArchivedChannels?.()}>
                  {props.showingArchivedChannels
                    ? t("sidebar.deletedChannels.hide")
                    : t("sidebar.deletedChannels.title")}
                </ContextMenu.Item>
              </Show>
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>
      </Show>
    </>
  );
}
