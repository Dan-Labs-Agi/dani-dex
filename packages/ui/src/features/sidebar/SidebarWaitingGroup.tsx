import type { WorkRequest } from "@dani-dex/team-client/running-work";
import { Button, CheckCheck, ContextMenu, EyeOff, Workflow } from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Match, Show, Switch } from "solid-js";
import { useText } from "../../text";
import { SidebarAgentIndicator, SidebarWaitChip, SidebarWaitTooltip } from "./SidebarAgentIndicator";
import { SidebarAgentRow } from "./SidebarAgentRow";
import { SidebarChannelRow } from "./SidebarChannelRow";
import { SidebarChatOrderSubmenu } from "./SidebarChatOrderSubmenu";
import { SIDEBAR_WAIT_TITLE } from "./sidebar-filtering";
import { useSidebarScope } from "./sidebar-scope";
import type { SidebarChannelWait, SidebarChatItem } from "./sidebar-types";

export function SidebarWaitingGroup() {
  const { listFiltered, props, waitingChats } = useSidebarScope();
  const { t } = useText();
  const requests = () => props.runningNow?.work.requests.length;
  const workflowRequests = () =>
    listFiltered() ? [] : (props.runningNow?.work.requests ?? []).filter(({ place }) => place.kind === "workflow");
  const countShows = () => !listFiltered() && !props.compact && (requests() ?? 0) > 0;
  return (
    <SidebarChatGroup
      shown={waitingChats().length + workflowRequests().length > 0 || countShows()}
      chats={waitingChats()}
      count={requests() ?? waitingChats().length}
      more={props.runningNow?.work.more}
      title={t("sidebar.waiting.title")}
      label={
        requests() === undefined
          ? t("sidebar.waiting.label", { count: waitingChats().length })
          : t("sidebar.waiting.requests", { count: requests() ?? 0 })
      }
    >
      <For each={workflowRequests()} keyed={(request) => request.key}>
        {(request) => <SidebarWorkflowRequestRow request={request()} />}
      </For>
    </SidebarChatGroup>
  );
}

function SidebarWorkflowRequestRow(rowProps: { request: WorkRequest }) {
  const { oneSidebar, props } = useSidebarScope();
  const { t } = useText();
  const title = () => (rowProps.request.place.kind === "workflow" ? rowProps.request.place.title : "");
  const state = () => t(SIDEBAR_WAIT_TITLE[rowProps.request.reason]);
  const wait = createMemo(
    (): SidebarChannelWait => ({
      kind: "waiting",
      reason: rowProps.request.reason,
      detail: rowProps.request.detail,
    }),
  );
  return (
    <div class="sidebar-agent-item">
      <SidebarWaitTooltip wait={wait()} menuOpen={false} name={props.compact || oneSidebar() ? title() : undefined}>
        <Button
          variant="ghost"
          type="button"
          class="agent-row"
          aria-label={`${title()}. ${state()}`}
          data-cuelume-navigate=""
          onClick={() => props.runningNow?.onOpen(rowProps.request.place)}
        >
          <span class="agent-row-avatar sidebar-waiting-workflow" aria-hidden="true">
            <Workflow />
            <SidebarAgentIndicator state={wait} />
          </span>
          <span class="agent-row-copy">
            <span class="agent-row-heading">
              <span class="agent-row-title">
                <strong dir="auto">{title()}</strong>
              </span>
              <SidebarWaitChip reason={rowProps.request.reason} />
            </span>
            <span class="agent-row-preview">{state()}</span>
          </span>
        </Button>
      </SidebarWaitTooltip>
    </div>
  );
}

export function SidebarUnreadGroup() {
  const { chatIsUnread, props, unreadChats } = useSidebarScope();
  const { t } = useText();
  const count = () => unreadChats().filter((chat) => chatIsUnread(chat.id)).length;
  return (
    <SidebarChatGroup
      shown={unreadChats().length > 0}
      chats={unreadChats()}
      count={count()}
      title={t("sidebar.unread.title")}
      label={t("sidebar.unread.label", { count: count() })}
      class="sidebar-unread-group"
      heading={(heading) => (
        <Show when={props.onChatOrderChange} fallback={<header>{heading()}</header>}>
          <ContextMenu.Root modal={false}>
            <ContextMenu.Trigger as="header">{heading()}</ContextMenu.Trigger>
            <ContextMenu.Portal>
              <ContextMenu.Content class="agent-context-menu" aria-label={t("sidebar.unread.actions")}>
                <Show when={props.onMarkAllRead}>
                  <ContextMenu.Item disabled={!props.hasUnread} onSelect={() => props.onMarkAllRead?.()}>
                    <CheckCheck class="agent-context-icon size-4" aria-hidden="true" />
                    <span>{t("sidebar.markAllRead")}</span>
                  </ContextMenu.Item>
                </Show>
                <ContextMenu.Item onSelect={() => props.onChatOrderChange?.("manual")}>
                  <EyeOff class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("sidebar.unread.turnOff")}</span>
                </ContextMenu.Item>
                <SidebarChatOrderSubmenu />
              </ContextMenu.Content>
            </ContextMenu.Portal>
          </ContextMenu.Root>
        </Show>
      )}
    />
  );
}

function SidebarChatGroup(props: {
  shown: boolean;
  chats: SidebarChatItem[];
  count: number;
  more?: boolean | undefined;
  title: string;
  label: string;
  class?: string;
  heading?: (heading: () => JSX.Element) => JSX.Element;
  children?: JSX.Element;
}) {
  const heading = () => (
    <h2 class="sidebar-waiting-group-name">
      {props.title}
      <Show when={props.count > 0}>
        <span class="sidebar-waiting-group-count" aria-hidden="true">
          {props.count}
          {props.more ? "+" : ""}
        </span>
      </Show>
    </h2>
  );
  return (
    <Show when={props.shown}>
      <section class={["sidebar-chat-group sidebar-waiting-group", props.class]} aria-label={props.label}>
        {props.heading ? props.heading(heading) : <header>{heading()}</header>}
        <For each={props.chats}>
          {(chat) => (
            <Switch>
              <Match when={chat.kind === "agent" ? chat.agent : undefined}>
                {(agent) => <SidebarAgentRow agent={agent()} waiting />}
              </Match>
              <Match when={chat.kind === "channel" ? chat.channel : undefined}>
                {(channel) => <SidebarChannelRow channel={channel()} waiting />}
              </Match>
            </Switch>
          )}
        </For>
        {props.children}
      </section>
    </Show>
  );
}
