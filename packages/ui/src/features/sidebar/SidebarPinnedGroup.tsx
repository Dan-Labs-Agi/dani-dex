import { coordinatorText } from "@dani-dex/contracts/coordinator-text";
import { Badge, buttonVariants, ContextMenu } from "@dani-dex/ui";
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { useText } from "../../text";
import { ChannelAvatar } from "../channels/ChannelAvatar";
import { SidebarAgentContextMenu } from "./SidebarAgentContextMenu";
import { SidebarAgentIndicator, SidebarPinnedAvatar } from "./SidebarAgentIndicator";
import { SidebarAgentRow } from "./SidebarAgentRow";
import { loadThreadsOnScreen } from "./SidebarAgentThreads";
import { SidebarChannelContextMenu } from "./SidebarChannelContextMenu";
import { SidebarChannelRow } from "./SidebarChannelRow";
import { SidebarNameTooltip } from "./SidebarNameTooltip";
import { sidebarUnreadBadge } from "./sidebar-agent-states";
import { sidebarRowDragPreview } from "./sidebar-drag-dom";
import { sidebarAgentStateLabel } from "./sidebar-filtering";
import { sidebarPinnedItemKey } from "./sidebar-pins";
import { useSidebarScope } from "./sidebar-scope";
import type { SidebarChatItem } from "./sidebar-types";

function SidebarPinnedRow(props: { chat: SidebarChatItem }) {
  return (
    <Switch>
      <Match when={props.chat.kind === "agent" ? props.chat.agent : undefined}>
        {(agent) => <SidebarAgentRow agent={agent()} pinned />}
      </Match>
      <Match when={props.chat.kind === "channel" ? props.chat.channel : undefined}>
        {(channel) => <SidebarChannelRow channel={channel()} pinned />}
      </Match>
    </Switch>
  );
}

export function SidebarPinnedGroup() {
  const {
    emptyPinnedDropVisible,
    dragOffset,
    dragOverPinnedKey,
    draggedPinnedKey,
    listFiltered,
    movePinnedItem,
    oneSidebar,
    pinnedDropActive,
    props,
    resolvedPinnedItems,
    startNativeItemDragging,
    stopSidebarDragging,
  } = useSidebarScope();
  const { t, format, sourceText } = useText();
  const chatName = (chat: SidebarChatItem) => (chat.kind === "agent" ? chat.agent.name : chat.channel.name);
  const chatIsActive = (chat: SidebarChatItem) =>
    chat.kind === "agent" ? props.activeAgentId === chat.id : props.activeChannelId === chat.id;
  const selectChat = (chat: SidebarChatItem) => {
    if (chat.kind === "agent") props.onSelectAgent(chat.id);
    else props.onSelectChannel?.(chat.id);
  };
  return (
    <Show when={resolvedPinnedItems().length > 0 || emptyPinnedDropVisible()}>
      <section
        class={[
          "sidebar-chat-group sidebar-pinned-group",
          {
            "sidebar-pinned-group-agent-drop-target": pinnedDropActive(),
            "sidebar-pinned-group-empty-target": emptyPinnedDropVisible(),
          },
        ]}
        aria-label={t("sidebar.pinned.label")}
      >
        <Show when={oneSidebar() && resolvedPinnedItems().length > 0}>
          <header>
            <h2 class="sidebar-section-name">{t("sidebar.pinned.title")}</h2>
          </header>
        </Show>
        <ul class="sidebar-pinned-list" data-dragging={draggedPinnedKey() ? "" : undefined}>
          <Show when={emptyPinnedDropVisible()}>
            <li class="sidebar-pinned-empty-drop">{t("sidebar.pinned.dropHint")}</li>
          </Show>
          <For each={resolvedPinnedItems()}>
            {(item) => {
              const key = () => sidebarPinnedItemKey(item.ref);
              const name = () => chatName(item.chat);
              const active = () => chatIsActive(item.chat);
              const [menuOpen, setMenuOpen] = createSignal(false);
              const [tile, setTile] = createSignal<HTMLElement>();
              let fromThreads = false;
              const inThreads = (target: EventTarget | null) =>
                target instanceof Element && target.closest(".sidebar-threads") !== null;
              loadThreadsOnScreen({
                element: tile,
                model: () => (item.chat.kind === "agent" && !oneSidebar() ? props.agentThreads : undefined),
                agentId: () => item.chat.id,
              });
              const pinnedPreview = () => {
                if (item.chat.kind === "agent") return item.chat.agent.preview;
                const lastMessage = item.chat.channel.lastMessage;
                if (lastMessage) return coordinatorText(lastMessage.author, lastMessage.text, sourceText);
                return props.channelPreviewsPending === true ? undefined : t("sidebar.channel.noMessages");
              };
              const channelWait = () => (item.chat.kind === "channel" ? props.channelWaits?.[item.chat.id] : undefined);
              const channelBadge = createMemo(() =>
                item.chat.kind === "channel"
                  ? sidebarUnreadBadge(item.chat.channel.unreadCount, channelWait())
                  : undefined,
              );
              const stateLabel = () => {
                const state = item.chat.kind === "agent" ? props.agentStates[item.chat.id] : channelWait();
                return state?.kind === "routine" || state?.kind === "waiting" || state?.kind === "limited"
                  ? sidebarAgentStateLabel(state, t, format)
                  : "";
              };
              const rowLabel = () => {
                if (item.chat.kind === "channel") {
                  return stateLabel()
                    ? t("sidebar.pinned.channelWithState", { name: name(), state: stateLabel() })
                    : t("sidebar.pinned.channel", { name: name() });
                }
                return stateLabel()
                  ? t("sidebar.pinned.agentWithState", { name: name(), state: stateLabel() })
                  : t("sidebar.pinned.agent", { name: name() });
              };
              return (
                <li
                  ref={setTile}
                  class={[
                    "sidebar-pinned-item",
                    {
                      "sidebar-pinned-item-dragging": draggedPinnedKey() === key(),
                      "sidebar-pinned-item-drag-over": dragOverPinnedKey() === key(),
                    },
                  ]}
                  style={`--sidebar-drag-x: ${dragOffset(key()).x}px; --sidebar-drag-y: ${dragOffset(key()).y}px;`}
                  data-pinned-key={key()}
                  draggable={listFiltered() ? "false" : "true"}
                  onPointerDown={(event) => {
                    fromThreads = inThreads(event.target);
                  }}
                  onDragStart={(event) => {
                    if (fromThreads) {
                      event.preventDefault();
                      return;
                    }
                    startNativeItemDragging(event, {
                      ...(oneSidebar() ? sidebarRowDragPreview(event.currentTarget) : {}),
                      className: "sidebar-pinned-drag-preview",
                      data: key(),
                      source: { kind: "pinned", id: item.chat.id, key: key(), origin: "pinned" },
                    });
                  }}
                  onDragEnd={stopSidebarDragging}
                  onKeyDown={(event) => {
                    if (!event.altKey || inThreads(event.target)) return;
                    const upOrDown = oneSidebar() && !event.shiftKey;
                    if (event.key === "ArrowLeft" || (upOrDown && event.key === "ArrowUp")) {
                      event.preventDefault();
                      movePinnedItem(key(), -1);
                    } else if (event.key === "ArrowRight" || (upOrDown && event.key === "ArrowDown")) {
                      event.preventDefault();
                      movePinnedItem(key(), 1);
                    }
                  }}
                >
                  <Show when={!oneSidebar()} fallback={<SidebarPinnedRow chat={item.chat} />}>
                    <SidebarNameTooltip
                      name={name()}
                      title={item.chat.kind === "agent" ? item.chat.agent.title : item.chat.channel.title}
                      preview={pinnedPreview()}
                      detail={stateLabel()}
                      menuOpen={menuOpen()}
                    >
                      <ContextMenu.Root modal={false} onOpenChange={setMenuOpen}>
                        <ContextMenu.Trigger
                          as="button"
                          type="button"
                          class={[
                            buttonVariants({ variant: "ghost" }),
                            "agent-row sidebar-pinned-row",
                            { "agent-row-active": active() },
                          ]}
                          aria-label={rowLabel()}
                          title={props.compact ? undefined : stateLabel() || undefined}
                          aria-pressed={active() ? "true" : "false"}
                          data-cuelume-navigate=""
                          onClick={() => selectChat(item.chat)}
                        >
                          <Switch>
                            <Match when={item.chat.kind === "agent" ? item.chat.agent : undefined}>
                              {(agent) => (
                                <>
                                  <SidebarPinnedAvatar
                                    agent={agent()}
                                    mood={props.agentMoods[agent().id] ?? "idle"}
                                    agentState={() => props.agentStates[agent().id]}
                                  />
                                  <span class="agent-row-copy sidebar-pinned-copy">
                                    <strong class="sidebar-pinned-name" title={name()}>
                                      {name()}
                                    </strong>
                                    <Show when={agent().title.trim()}>
                                      {(label) => (
                                        <Badge class="sidebar-pinned-title" title={label()}>
                                          <span>{label()}</span>
                                        </Badge>
                                      )}
                                    </Show>
                                  </span>
                                  <Show when={props.agentStates[agent().id]}>
                                    {(state) => (
                                      <span class="sr-only">{sidebarAgentStateLabel(state(), t, format)}</span>
                                    )}
                                  </Show>
                                </>
                              )}
                            </Match>
                            <Match when={item.chat.kind === "channel" ? item.chat.channel : undefined}>
                              {(channel) => (
                                <>
                                  <span class="agent-row-avatar sidebar-pinned-avatar">
                                    <ChannelAvatar
                                      members={channel().members}
                                      agents={props.agents}
                                      layout="cluster"
                                      icon={channel().icon}
                                      imageUrl={channel().imageUrl}
                                    />
                                    <SidebarAgentIndicator state={channelBadge} />
                                  </span>
                                  <span class="agent-row-copy sidebar-pinned-copy">
                                    <strong class="sidebar-pinned-name" title={name()}>
                                      {name()}
                                    </strong>
                                    <Show when={channel().title.trim()}>
                                      {(label) => (
                                        <Badge class="sidebar-pinned-title" title={label()}>
                                          <span>{label()}</span>
                                        </Badge>
                                      )}
                                    </Show>
                                  </span>
                                  <Show when={channel().unreadCount > 0}>
                                    <span class="sr-only">
                                      {t("sidebar.channel.unread", { count: channel().unreadCount })}
                                    </span>
                                  </Show>
                                </>
                              )}
                            </Match>
                          </Switch>
                        </ContextMenu.Trigger>
                        <Switch>
                          <Match when={item.chat.kind === "agent" ? item.chat.agent : undefined}>
                            {(agent) => <SidebarAgentContextMenu agent={agent()} pinned={true} />}
                          </Match>
                          <Match when={item.chat.kind === "channel" ? item.chat.channel : undefined}>
                            {(channel) => <SidebarChannelContextMenu channel={channel()} pinned={true} />}
                          </Match>
                        </Switch>
                      </ContextMenu.Root>
                    </SidebarNameTooltip>
                  </Show>
                </li>
              );
            }}
          </For>
        </ul>
      </section>
    </Show>
  );
}
