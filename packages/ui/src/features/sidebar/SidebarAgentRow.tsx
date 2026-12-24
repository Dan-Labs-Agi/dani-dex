import { AppWindow, Badge, buttonVariants, Clock3, ContextMenu, Lock } from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import type { AgentProfile } from "../../data";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { agentAccessLockLabel } from "../agents/agent-access";
import { SidebarAgentContextMenu } from "./SidebarAgentContextMenu";
import { SidebarAgentIndicator, SidebarWaitChip, SidebarWaitFacts, SidebarWaitTooltip } from "./SidebarAgentIndicator";
import { loadThreadsOnScreen, SidebarAgentThreads } from "./SidebarAgentThreads";
import { SidebarNameTooltip, SidebarRowFacts } from "./SidebarNameTooltip";
import { sidebarAgentStateLabel, sidebarMessageTime, sidebarUsageResetTime } from "./sidebar-filtering";
import { useSidebarScope } from "./sidebar-scope";

export function SidebarAgentRow(rowProps: {
  agent: AgentProfile;
  waiting?: boolean;
  userHidden?: boolean;
  pinned?: boolean;
}) {
  const {
    dragOffset,
    draggedChatId,
    endChatDragging,
    chatsDraggable,
    oneSidebar,
    props,
    sidebarClickIsSuppressed,
    startChatDragging,
    userHiddenSince,
  } = useSidebarScope();
  const { t, format } = useText();
  const title = () => rowProps.agent.title.trim();
  const lockLabel = () => agentAccessLockLabel(rowProps.agent, t);
  const accessLabel = () => (lockLabel() ? `. ${lockLabel()}` : "");
  const inWindow = () => props.windowAgentIds?.has(rowProps.agent.id) ?? false;
  const windowLabel = () => (inWindow() ? `. ${t("sidebar.agentMenu.inWindow")}` : "");
  const paused = () => rowProps.userHidden === true && props.userHiddenAgentsWork !== true;
  const hiddenByUser = () => userHiddenSince(rowProps.agent.id) !== undefined;
  const state = () => (paused() ? undefined : props.agentStates[rowProps.agent.id]);
  const hiddenDetail = () => {
    const since = paused() ? userHiddenSince(rowProps.agent.id) : undefined;
    return since
      ? t("sidebar.hidden.since", { date: format.date(new Date(since), { month: "short", day: "numeric" }) })
      : "";
  };
  const mood = () => (paused() ? "asleep" : (props.agentMoods[rowProps.agent.id] ?? "idle"));
  const hiddenLabel = () => (hiddenByUser() ? `${t("sidebar.hidden.title")}. ` : "");
  const draggable = () => chatsDraggable() && !props.compact && !rowProps.waiting && !rowProps.userHidden;
  const wait = () => {
    const current = state();
    return (rowProps.waiting || oneSidebar()) && current?.kind === "waiting" ? current : undefined;
  };
  const time = () =>
    rowProps.agent.updatedAt ? sidebarMessageTime(rowProps.agent.updatedAt, format) : rowProps.agent.time;
  const detail = () => hiddenDetail() || wait()?.detail || rowProps.agent.preview;
  const labelDetail = () => (wait()?.detail ? "" : `. ${hiddenLabel()}${detail()}`);
  const [menuOpen, setMenuOpen] = createSignal(false);
  const [rowElement, setRowElement] = createSignal<HTMLElement>();
  const [threadCardOpen, setThreadCardOpen] = createSignal(false);
  const [threadCardReady, setThreadCardReady] = createSignal(false);
  const factsInCard = () => oneSidebar() && threadCardReady();
  const coverOpen = () => menuOpen() || threadCardOpen();
  let dragFromThreads = false;
  const threads = () => (props.compact || paused() ? undefined : props.agentThreads);
  loadThreadsOnScreen({
    element: rowElement,
    model: () => (paused() ? undefined : props.agentThreads),
    agentId: () => rowProps.agent.id,
  });
  const limit = () => {
    const current = state();
    return current?.kind === "limited" ? current : undefined;
  };
  const stateLabel = () => {
    const current = state();
    return current?.kind === "routine" || current?.kind === "waiting" || current?.kind === "limited"
      ? sidebarAgentStateLabel(current, t, format)
      : "";
  };
  const routineLabel = () => (state()?.kind === "routine" || limit() ? stateLabel() : "");
  const nameLabel = () =>
    rowProps.pinned ? t("sidebar.pinned.agent", { name: rowProps.agent.name }) : rowProps.agent.name;
  const waitingRowFacts = () => <SidebarRowFacts name={rowProps.agent.name} title={title()} time={time()} />;
  const facts = () => (
    <Show
      when={wait()}
      fallback={
        <SidebarRowFacts
          name={rowProps.agent.name}
          title={title()}
          preview={detail()}
          state={state()}
          time={paused() ? undefined : time()}
        />
      }
    >
      {(current) => (
        <>
          {waitingRowFacts()}
          <SidebarWaitFacts wait={current()} />
        </>
      )}
    </Show>
  );
  const row = (): JSX.Element => (
    <ContextMenu.Root modal={false} onOpenChange={setMenuOpen}>
      <ContextMenu.Trigger
        ref={setRowElement}
        as="button"
        type="button"
        class={[
          buttonVariants({ variant: "ghost" }),
          "agent-row",
          {
            "agent-row-active": props.activeAgentId === rowProps.agent.id,
            "sidebar-agent-row-dragging": draggedChatId() === rowProps.agent.id,
          },
        ]}
        aria-label={`${nameLabel()}${title() ? `, ${title()}` : ""}${accessLabel()}${windowLabel()}${labelDetail()}${stateLabel() ? `. ${stateLabel()}` : ""}`}
        title={props.compact || oneSidebar() ? undefined : routineLabel() || undefined}
        aria-pressed={props.activeAgentId === rowProps.agent.id ? "true" : "false"}
        aria-keyshortcuts={rowProps.pinned ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
        data-cuelume-navigate=""
        onClick={(event: MouseEvent) => {
          if (!sidebarClickIsSuppressed(event)) props.onSelectAgent(rowProps.agent.id);
        }}
      >
        <span class="agent-row-avatar">
          <AgentAvatar agent={rowProps.agent} motion="idle" mood={mood()} workingFaces />
          <SidebarAgentIndicator state={state} />
        </span>
        <span class="agent-row-copy">
          <span class="agent-row-heading">
            <span class="agent-row-title">
              <span class="agent-row-name">
                <strong dir="auto">{rowProps.agent.name}</strong>
                <Show when={lockLabel()}>
                  <span class="agent-row-access" title={lockLabel()}>
                    <Lock aria-hidden="true" />
                  </span>
                </Show>
                <Show when={inWindow()}>
                  <span class="agent-row-access" title={t("sidebar.agentMenu.inWindow")}>
                    <AppWindow aria-hidden="true" />
                  </span>
                </Show>
              </span>
              <Show when={title()}>
                {(label) => (
                  <Badge class="agent-role-badge" title={label()}>
                    <span dir="auto">{label()}</span>
                  </Badge>
                )}
              </Show>
            </span>
            <Show
              when={wait()}
              fallback={
                <Show
                  when={limit()}
                  fallback={
                    <Show when={!paused()}>
                      <span class="agent-row-time">{time()}</span>
                    </Show>
                  }
                >
                  {(current) => (
                    <span class="agent-row-wait-chip">
                      <Clock3 aria-hidden="true" />
                      {sidebarUsageResetTime(current().resetsAt, format) ?? t("sidebar.state.usageLimitChip")}
                    </span>
                  )}
                </Show>
              }
            >
              {(current) => <SidebarWaitChip reason={current().reason} />}
            </Show>
          </span>
          <span class="agent-row-preview" dir="auto">
            {detail()}
          </span>
        </span>
        <Show when={state()}>
          {(state) => <span class="sr-only">{sidebarAgentStateLabel(state(), t, format)}</span>}
        </Show>
      </ContextMenu.Trigger>
      <SidebarAgentContextMenu agent={rowProps.agent} pinned={rowProps.pinned === true} userHidden={hiddenByUser()} />
    </ContextMenu.Root>
  );
  return (
    /* biome-ignore lint/a11y/noStaticElementInteractions: Native drag belongs to the wrapper around the accessible button. */
    <div
      class={[
        "sidebar-agent-item",
        {
          "sidebar-agent-item-user-hidden": rowProps.userHidden === true,
          "sidebar-agent-item-dragging": draggedChatId() === rowProps.agent.id,
          "sidebar-drag-shifting": dragOffset(rowProps.agent.id).y !== 0,
        },
      ]}
      style={`--sidebar-drag-y: ${dragOffset(rowProps.agent.id).y}px;`}
      data-chat-id={rowProps.waiting || rowProps.userHidden || rowProps.pinned ? undefined : rowProps.agent.id}
      draggable={rowProps.pinned ? undefined : draggable() ? "true" : "false"}
      onPointerDown={(event: PointerEvent) => {
        dragFromThreads = event.target instanceof Element && event.target.closest(".sidebar-threads") !== null;
      }}
      onDragStart={(event: DragEvent & { currentTarget: HTMLElement }) => {
        if (dragFromThreads) {
          event.preventDefault();
          return;
        }
        startChatDragging(event, rowProps.agent.id);
      }}
      onDragEnd={endChatDragging}
    >
      <Show
        when={wait()}
        fallback={
          <SidebarNameTooltip
            name={rowProps.agent.name}
            title={title()}
            preview={detail()}
            detail={routineLabel()}
            state={state()}
            time={paused() ? undefined : time()}
            focusOnly={factsInCard()}
            menuOpen={coverOpen()}
          >
            {row()}
          </SidebarNameTooltip>
        }
      >
        {(current) => (
          <SidebarWaitTooltip
            wait={current()}
            focusOnly={factsInCard()}
            menuOpen={coverOpen()}
            name={props.compact ? rowProps.agent.name : undefined}
            facts={oneSidebar() ? waitingRowFacts() : undefined}
          >
            {row()}
          </SidebarWaitTooltip>
        )}
      </Show>
      <Show when={threads()}>
        {(model) => (
          <SidebarAgentThreads
            model={model()}
            agentId={rowProps.agent.id}
            agentName={rowProps.agent.name}
            row={rowElement()}
            menuOpen={menuOpen()}
            facts={oneSidebar() ? facts() : undefined}
            onCardChange={setThreadCardOpen}
            onCardReadyChange={setThreadCardReady}
          />
        )}
      </Show>
    </div>
  );
}
