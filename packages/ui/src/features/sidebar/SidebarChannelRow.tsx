import { coordinatorText } from "@dani-dex/contracts/coordinator-text";
import type { ChannelSummary } from "@dani-dex/contracts/ipc";
import { Badge, buttonVariants, ContextMenu } from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, Show } from "solid-js";
import { useText } from "../../text";
import { ChannelAvatar } from "../channels/ChannelAvatar";
import { SidebarAgentIndicator, SidebarWaitChip, SidebarWaitTooltip } from "./SidebarAgentIndicator";
import { SidebarChannelContextMenu, SidebarDeletedChannelContextMenu } from "./SidebarChannelContextMenu";
import { SidebarNameTooltip, SidebarRowFacts } from "./SidebarNameTooltip";
import { sidebarUnreadBadge } from "./sidebar-agent-states";
import { sidebarAgentStateLabel, sidebarMessageTime } from "./sidebar-filtering";
import { useSidebarScope } from "./sidebar-scope";
import type { SidebarAgentState } from "./sidebar-types";

export function SidebarChannelRow(rowProps: { channel: ChannelSummary; waiting?: boolean; pinned?: boolean }) {
  const {
    dragOffset,
    draggedChatId,
    endChatDragging,
    chatsDraggable,
    oneSidebar,
    props,
    sidebarClickIsSuppressed,
    startChatDragging,
  } = useSidebarScope();
  const { t, format, sourceText } = useText();
  const active = () => props.activeChannelId === rowProps.channel.id;
  const channelWait = () => props.channelWaits?.[rowProps.channel.id];
  const badgeState = createMemo((): SidebarAgentState | undefined => {
    const mark = sidebarUnreadBadge(rowProps.channel.unreadCount, channelWait());
    if (!oneSidebar() || rowProps.channel.activeTasks === 0 || mark?.kind === "waiting") return mark;
    return { kind: "working" };
  });
  const wait = () => (rowProps.waiting || oneSidebar() ? channelWait() : undefined);
  const stateLabel = () => {
    const current = channelWait();
    return current ? sidebarAgentStateLabel(current, t, format) : "";
  };
  const waitLabel = () => (stateLabel() ? `. ${stateLabel()}` : "");
  const nameLabel = () =>
    rowProps.pinned ? t("sidebar.pinned.channel", { name: rowProps.channel.name }) : rowProps.channel.name;
  const draggable = () => !rowProps.channel.archived && chatsDraggable() && !props.compact && !rowProps.waiting;
  const [menuOpen, setMenuOpen] = createSignal(false);
  const title = () => rowProps.channel.title.trim();
  const previewPending = () => props.channelPreviewsPending === true && !rowProps.channel.lastMessage;
  const time = () =>
    previewPending() ? "" : sidebarMessageTime(rowProps.channel.lastMessage?.at ?? rowProps.channel.createdAt, format);
  const timeAndMembers = () =>
    [time(), t("sidebar.channel.members", { count: rowProps.channel.members.length })].filter(Boolean).join(" \u00b7 ");
  const lastMessageText = () => {
    const message = rowProps.channel.lastMessage;
    if (!message) return undefined;
    return coordinatorText(message.author, message.text, sourceText);
  };
  const preview = () => {
    const text = wait()?.detail || (lastMessageText() ?? (previewPending() ? "" : t("sidebar.channel.noMessages")));
    return rowProps.channel.activeTasks > 0 ? t("sidebar.channel.workingPreview", { preview: text }) : text;
  };
  const labelPreview = () => (wait()?.detail && rowProps.channel.activeTasks === 0 ? "" : `. ${preview()}`);
  const row = (): JSX.Element => (
    <ContextMenu.Root modal={false} onOpenChange={setMenuOpen}>
      <ContextMenu.Trigger
        as="button"
        type="button"
        class={[
          buttonVariants({ variant: "ghost" }),
          "agent-row channel-row",
          {
            "agent-row-active": active(),
            "sidebar-agent-row-dragging": draggedChatId() === rowProps.channel.id,
          },
        ]}
        aria-label={`${nameLabel()}${title() ? `, ${title()}` : ""}${labelPreview()}${waitLabel()}`}
        aria-pressed={active() ? "true" : "false"}
        aria-keyshortcuts={rowProps.pinned ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
        data-cuelume-navigate=""
        onClick={(event: MouseEvent) => {
          if (!sidebarClickIsSuppressed(event)) props.onSelectChannel?.(rowProps.channel.id);
        }}
      >
        <span class="agent-row-avatar">
          <ChannelAvatar
            members={rowProps.channel.members}
            agents={props.agents}
            layout="cluster"
            icon={rowProps.channel.icon}
            imageUrl={rowProps.channel.imageUrl}
          />
          <SidebarAgentIndicator state={badgeState} />
        </span>
        <span class="agent-row-copy">
          <span class="agent-row-heading">
            <span class="agent-row-title">
              <strong dir="auto">{rowProps.channel.name}</strong>
              <Show when={title()}>
                {(label) => (
                  <Badge class="agent-role-badge" title={label()}>
                    <span dir="auto">{label()}</span>
                  </Badge>
                )}
              </Show>
            </span>
            <Show when={wait()} fallback={<span class="agent-row-time">{time()}</span>}>
              {(current) => <SidebarWaitChip reason={current().reason} />}
            </Show>
          </span>
          <span class="agent-row-preview" dir="auto">
            {preview()}
          </span>
        </span>
        <Show when={rowProps.channel.unreadCount > 0}>
          <span class="sr-only">{t("sidebar.channel.unread", { count: rowProps.channel.unreadCount })}</span>
        </Show>
      </ContextMenu.Trigger>
      <Show
        when={!rowProps.channel.archived}
        fallback={
          <Show when={props.onRestoreChannel}>
            <SidebarDeletedChannelContextMenu channel={rowProps.channel} />
          </Show>
        }
      >
        <SidebarChannelContextMenu channel={rowProps.channel} pinned={rowProps.pinned === true} />
      </Show>
    </ContextMenu.Root>
  );
  return (
    /* biome-ignore lint/a11y/noStaticElementInteractions: Native drag belongs to the wrapper around the accessible button. */
    <div
      class={[
        "sidebar-agent-item",
        {
          "sidebar-agent-item-dragging": draggedChatId() === rowProps.channel.id,
          "sidebar-drag-shifting": dragOffset(rowProps.channel.id).y !== 0,
        },
      ]}
      style={`--sidebar-drag-y: ${dragOffset(rowProps.channel.id).y}px;`}
      data-chat-id={rowProps.waiting || rowProps.pinned ? undefined : rowProps.channel.id}
      draggable={rowProps.pinned ? undefined : draggable() ? "true" : "false"}
      onDragStart={(event: DragEvent & { currentTarget: HTMLElement }) => startChatDragging(event, rowProps.channel.id)}
      onDragEnd={endChatDragging}
    >
      <Show
        when={wait()}
        fallback={
          <SidebarNameTooltip
            name={rowProps.channel.name}
            title={title()}
            preview={preview()}
            detail={stateLabel()}
            state={sidebarUnreadBadge(rowProps.channel.unreadCount, channelWait())}
            time={timeAndMembers()}
            menuOpen={menuOpen()}
          >
            {row()}
          </SidebarNameTooltip>
        }
      >
        {(current) => (
          <SidebarWaitTooltip
            wait={current()}
            menuOpen={menuOpen()}
            name={props.compact ? rowProps.channel.name : undefined}
            facts={
              oneSidebar() ? (
                <SidebarRowFacts name={rowProps.channel.name} title={title()} time={timeAndMembers()} />
              ) : undefined
            }
          >
            {row()}
          </SidebarWaitTooltip>
        )}
      </Show>
    </div>
  );
}
