import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import {
  Archive,
  Button,
  ChevronDown,
  ChevronRight,
  ContextMenu,
  Input,
  MessageCirclePlus,
  PanelRight,
  PencilLine,
  Plus,
  Popover,
  Split,
  Trash2,
} from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { observeOnScreen } from "../../on-screen";
import { useText } from "../../text";
import { ThreadStatusText, ThreadTabIcon } from "../conversation/threads/ThreadStatusMark";
import { ThreadTitle } from "../conversation/threads/ThreadTitle";
import { DRAFT_THREAD_ID, type ThreadItem, threadBusy } from "../conversation/threads/thread-types";
import { SidebarWaitChip } from "./SidebarAgentIndicator";
import { ONE_SIDEBAR_NAME_TOOLTIP_OPEN_DELAY } from "./SidebarNameTooltip";
import { sidebarMessageTime } from "./sidebar-filtering";
import { useSidebarScope } from "./sidebar-scope";
import { type SidebarAgentThreads as SidebarAgentThreadsModel, sidebarAgentThreadsId } from "./sidebar-types";

const CARD_OPEN_DELAY = 700;
const CARD_CLOSE_DELAY = 220;
const RECENT_LIMIT = 4;
const RENAME_FOCUS_GUARD = 400;

function staysShown(thread: ThreadItem, openId: string | undefined): boolean {
  return thread.id === openId || thread.status.kind !== "idle" || (thread.unread ?? 0) > 0;
}

function ThreadRename(props: { title: string; onFinish: (title: string | null, refocus: boolean) => void }) {
  const { t } = useText();
  const startedAt = performance.now();
  let finished = false;
  const finish = (title: string | null, refocus: boolean) => {
    if (finished) return;
    finished = true;
    props.onFinish(title, refocus);
  };
  return (
    <Input
      ref={(field: HTMLInputElement) =>
        requestAnimationFrame(() => {
          field.focus();
          field.select();
        })
      }
      class="sidebar-thread-rename"
      size="sm"
      dir="auto"
      aria-label={t("conversation.threads.name")}
      maxlength={INPUT_LIMITS.agentTaskTitle}
      defaultValue={props.title}
      onKeyDown={(event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
        if (event.isComposing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          finish(event.currentTarget.value, true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(null, true);
        }
      }}
      onBlur={(event: FocusEvent & { currentTarget: HTMLInputElement }) => {
        const field = event.currentTarget;
        if (performance.now() - startedAt < RENAME_FOCUS_GUARD) {
          requestAnimationFrame(() => field.focus());
          return;
        }
        finish(field.value, false);
      }}
    />
  );
}

function ThreadRowItem(props: {
  model: SidebarAgentThreadsModel;
  agentId: string;
  thread: ThreadItem;
  class?: string | undefined;
  index?: number | undefined;
  onHoldChange?: ((held: boolean) => void) | undefined;
  children: JSX.Element;
}) {
  const { t } = useText();
  const [menuOpen, setMenuOpen] = createSignal(false);
  const [renaming, setRenaming] = createSignal(false);
  const busy = () => threadBusy(props.thread.status);
  const removable = () => props.model.onArchive !== undefined || props.model.onDelete !== undefined;
  const movable = () => props.model.onRename !== undefined || props.model.onOpenBeside !== undefined;
  let item: HTMLElement | undefined;
  let held = false;
  const hold = (next: boolean) => {
    if (held === next) return;
    held = next;
    props.onHoldChange?.(next);
  };
  createEffect(() => menuOpen() || renaming(), hold);
  onCleanup(() => hold(false));
  const finishRename = (title: string | null, refocus: boolean) => {
    setRenaming(false);
    const next = title?.trim();
    if (next && next !== props.thread.title) props.model.onRename?.(props.agentId, props.thread.id, next);
    if (refocus) requestAnimationFrame(() => item?.querySelector("button")?.focus());
  };
  const style = () => (props.index === undefined ? undefined : { "--sidebar-thread-index": props.index });
  return (
    <Show
      when={removable() || movable()}
      fallback={
        <li class={props.class} style={style()}>
          {props.children}
        </li>
      }
    >
      <ContextMenu.Root modal={false} onOpenChange={setMenuOpen}>
        <ContextMenu.Trigger
          ref={(element: HTMLElement) => {
            item = element;
          }}
          as="li"
          class={props.class ?? ""}
          style={style() ?? {}}
        >
          <Show when={renaming()} fallback={props.children}>
            <ThreadRename title={props.thread.title} onFinish={finishRename} />
          </Show>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content class="agent-context-menu" aria-label={t("conversation.threads.actions")}>
            <Show when={props.model.onRename}>
              <ContextMenu.Item onSelectAfterClose={() => setRenaming(true)}>
                <PencilLine class="agent-context-icon size-4" aria-hidden="true" />
                <span>{t("common.rename")}</span>
              </ContextMenu.Item>
            </Show>
            <Show when={props.model.onOpenBeside}>
              {(openBeside) => (
                <ContextMenu.Item onSelect={() => openBeside()(props.agentId, props.thread.id)}>
                  <PanelRight class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("conversation.threads.toSide")}</span>
                </ContextMenu.Item>
              )}
            </Show>
            <Show when={movable() && removable()}>
              <ContextMenu.Separator />
            </Show>
            <Show when={props.model.onArchive}>
              {(archive) => (
                <ContextMenu.Item disabled={busy()} onSelect={() => archive()(props.agentId, props.thread.id)}>
                  <Archive class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("conversation.threads.archive")}</span>
                </ContextMenu.Item>
              )}
            </Show>
            <Show when={props.model.onDelete}>
              {(remove) => (
                <ContextMenu.Item
                  class="ui-action-menu-danger"
                  disabled={busy() || props.thread.status.kind === "queued"}
                  onSelect={() => remove()(props.agentId, props.thread.id)}
                >
                  <Trash2 class="agent-context-icon size-4" aria-hidden="true" />
                  <span>{t("common.delete")}</span>
                </ContextMenu.Item>
              )}
            </Show>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </Show>
  );
}

function ThreadTimeOrWait(props: { thread: ThreadItem; class: string }) {
  const { format } = useText();
  const waitReason = () => (props.thread.status.kind === "waiting" ? props.thread.status.reason : undefined);
  return (
    <Show
      when={waitReason()}
      fallback={<span class={props.class}>{sidebarMessageTime(props.thread.updatedAt, format)}</span>}
    >
      {(reason) => <SidebarWaitChip reason={reason()} />}
    </Show>
  );
}

function ThreadRow(props: {
  model: SidebarAgentThreadsModel;
  agentId: string;
  thread: ThreadItem;
  current: boolean;
  index: number;
  onOpen: () => void;
}) {
  return (
    <ThreadRowItem
      model={props.model}
      agentId={props.agentId}
      thread={props.thread}
      class="sidebar-thread-item"
      index={props.index}
    >
      <Button
        variant="ghost"
        class="sidebar-thread-row"
        aria-current={props.current ? "page" : undefined}
        onClick={props.onOpen}
      >
        <span class="sidebar-thread-icon" aria-hidden="true">
          <ThreadTabIcon status={props.thread.status} unread={props.thread.unread} />
        </span>
        <ThreadTitle class="sidebar-thread-title" title={props.thread.title} />
        <ThreadStatusText status={props.thread.status} unread={props.thread.unread} />
        <ThreadTimeOrWait thread={props.thread} class="sidebar-thread-time" />
      </Button>
    </ThreadRowItem>
  );
}

function InlineThreads(props: {
  model: SidebarAgentThreadsModel;
  agentId: string;
  agentName: string;
  threads: readonly ThreadItem[];
  open: boolean;
}) {
  const { t } = useText();
  const { oneSidebar } = useSidebarScope();
  const [all, setAll] = createSignal(false);
  const openId = () => props.model.openId(props.agentId);
  const draft = () => props.model.hasDraft(props.agentId);
  const recent = createMemo(() =>
    props.threads.filter((thread, index) => index < RECENT_LIMIT || staysShown(thread, openId())),
  );
  const folded = () => props.threads.length - recent().length;
  const shown = () => (all() ? props.threads : recent());
  const newThread = (): JSX.Element => (
    <Show when={props.model.onNew}>
      {(onNew) => (
        <li class="sidebar-thread-item" style={{ "--sidebar-thread-index": oneSidebar() ? 0 : shown().length + 1 }}>
          <Button
            variant="ghost"
            class="sidebar-thread-row sidebar-thread-new"
            aria-current={openId() === DRAFT_THREAD_ID ? "page" : undefined}
            onClick={() => (draft() ? props.model.onOpen(props.agentId, DRAFT_THREAD_ID) : onNew()(props.agentId))}
          >
            <span class="sidebar-thread-icon" aria-hidden="true">
              {oneSidebar() ? <Plus /> : <MessageCirclePlus />}
            </span>
            <span class="sidebar-thread-title">{t("sidebar.agentMenu.newThread")}</span>
            <Show when={draft()}>
              <span class="sidebar-thread-time">{t("sidebar.threads.draft")}</span>
            </Show>
          </Button>
        </li>
      )}
    </Show>
  );
  return (
    <div class="sidebar-threads" data-open={props.open ? "" : undefined} inert={!props.open}>
      <div class="sidebar-threads-clip">
        <ul class="sidebar-threads-list" aria-label={t("sidebar.threads.label", { name: props.agentName })}>
          <Show when={oneSidebar()}>{newThread()}</Show>
          <For each={shown()} keyed={(thread) => thread.id}>
            {(thread, index) => (
              <ThreadRow
                model={props.model}
                agentId={props.agentId}
                thread={thread()}
                current={openId() === thread().id}
                index={index()}
                onOpen={() => props.model.onOpen(props.agentId, thread().id)}
              />
            )}
          </For>
          <Show when={folded() > 0}>
            <li class="sidebar-thread-item" style={{ "--sidebar-thread-index": shown().length }}>
              <Button
                variant="ghost"
                class="sidebar-thread-row sidebar-thread-more"
                aria-expanded={all() ? "true" : "false"}
                onClick={() => setAll(!all())}
              >
                <span class="sidebar-thread-icon" aria-hidden="true">
                  <ChevronDown class="sidebar-thread-more-icon" />
                </span>
                <span class="sidebar-thread-title">
                  {all() ? t("sidebar.threads.less") : t("sidebar.threads.more", { count: folded() })}
                </span>
              </Button>
            </li>
          </Show>
          <Show when={!oneSidebar()}>{newThread()}</Show>
        </ul>
      </div>
    </div>
  );
}

function ThreadCard(props: {
  model: SidebarAgentThreadsModel;
  agentId: string;
  agentName: string;
  threads: readonly ThreadItem[];
  open: boolean;
  anchor: HTMLElement | undefined;
  onKeep: () => void;
  onLeave: () => void;
  onClose: () => void;
  facts?: JSX.Element;
}) {
  const { t } = useText();
  const [rowHeld, setRowHeld] = createSignal(false);
  let content: HTMLElement | undefined;
  const pick = (action: () => void) => {
    props.onClose();
    action();
  };
  const rowHoldChange = (held: boolean) => {
    setRowHeld(held);
    if (held) props.onKeep();
    else if (!content?.matches(":hover") && !props.anchor?.matches(":hover")) props.onLeave();
  };
  createEffect(
    () => props.open,
    (open) => {
      if (!open) setRowHeld(false);
    },
  );
  return (
    <Popover.Root
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      anchorRef={() => props.anchor}
      placement="right-start"
      gutter={14}
      modal={false}
    >
      <Popover.Portal>
        <Popover.Content
          ref={(element: HTMLElement) => {
            content = element;
          }}
          class="ui-action-menu sidebar-threads-card"
          aria-label={t("sidebar.threads.label", { name: props.agentName })}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (rowHeld()) event.preventDefault();
          }}
          onPointerEnter={props.onKeep}
          onPointerLeave={() => {
            if (!rowHeld()) props.onLeave();
          }}
        >
          <Show when={props.facts}>{(facts) => <div class="sidebar-threads-card-facts">{facts()}</div>}</Show>
          <Show when={props.model.onNew}>
            {(onNew) => (
              <Button
                variant="ghost"
                class="sidebar-threads-card-row sidebar-threads-card-new"
                onClick={() => pick(() => onNew()(props.agentId))}
              >
                <span class="sidebar-threads-card-icon" aria-hidden="true">
                  <MessageCirclePlus />
                </span>
                <span class="sidebar-threads-card-title">{t("sidebar.agentMenu.newThread")}</span>
                <Show when={props.model.hasDraft(props.agentId)}>
                  <span class="sidebar-threads-card-time">{t("sidebar.threads.draft")}</span>
                </Show>
              </Button>
            )}
          </Show>
          <ul class="sidebar-threads-card-list">
            <For each={props.threads} keyed={(thread) => thread.id}>
              {(thread) => (
                <ThreadRowItem
                  model={props.model}
                  agentId={props.agentId}
                  thread={thread()}
                  onHoldChange={rowHoldChange}
                >
                  <Button
                    variant="ghost"
                    class="sidebar-threads-card-row"
                    aria-current={props.model.openId(props.agentId) === thread().id ? "page" : undefined}
                    onClick={() => pick(() => props.model.onOpen(props.agentId, thread().id))}
                  >
                    <span class="sidebar-threads-card-icon" aria-hidden="true">
                      <ThreadTabIcon status={thread().status} unread={thread().unread} />
                    </span>
                    <ThreadTitle class="sidebar-threads-card-title" title={thread().title} />
                    <ThreadStatusText status={thread().status} unread={thread().unread} />
                    <ThreadTimeOrWait thread={thread()} class="sidebar-threads-card-time" />
                  </Button>
                </ThreadRowItem>
              )}
            </For>
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function loadThreadsOnScreen(input: {
  element: () => HTMLElement | undefined;
  model: () => SidebarAgentThreadsModel | undefined;
  agentId: () => string;
}): void {
  const [onScreen, setOnScreen] = createSignal(false);
  createEffect(input.element, (element) => (element ? observeOnScreen(element, setOnScreen) : undefined));
  createEffect(
    () => {
      const model = onScreen() ? input.model() : undefined;
      return model && { load: model.load, generation: model.generation, agentId: input.agentId() };
    },
    (shown) => shown?.load(shown.agentId),
  );
}

export function SidebarThreadsSubmenu(menuProps: { agentId: string }) {
  const { t } = useText();
  const { props } = useSidebarScope();
  const threads = createMemo(() => props.agentThreads?.threads(menuProps.agentId) ?? []);
  const draft = () => props.agentThreads?.hasDraft(menuProps.agentId) ?? false;
  const open = (threadId: string) => props.agentThreads?.onOpen(menuProps.agentId, threadId);
  createEffect(
    () => ({ load: props.agentThreads?.load, agentId: menuProps.agentId }),
    ({ load, agentId }) => load?.(agentId),
  );
  return (
    <Show when={threads().length > 0 || draft()}>
      <ContextMenu.Sub>
        <ContextMenu.SubTrigger>
          <Split class="agent-context-icon size-4" aria-hidden="true" />
          <span>{t("conversation.sidePanel.pane.threads")}</span>
          <ChevronRight class="agent-context-submenu-chevron size-4" aria-hidden="true" />
        </ContextMenu.SubTrigger>
        <ContextMenu.Portal>
          <ContextMenu.SubContent
            class="ui-action-menu agent-context-menu agent-context-submenu sidebar-threads-menu"
            aria-label={t("conversation.sidePanel.pane.threads")}
          >
            <Show when={draft()}>
              <ContextMenu.Item onSelect={() => open(DRAFT_THREAD_ID)}>
                <span class="sidebar-threads-card-icon" aria-hidden="true">
                  <MessageCirclePlus />
                </span>
                <span class="sidebar-threads-card-title">{t("sidebar.agentMenu.newThread")}</span>
                <span class="sidebar-threads-card-time">{t("sidebar.threads.draft")}</span>
              </ContextMenu.Item>
            </Show>
            <For each={threads()} keyed={(thread) => thread.id}>
              {(thread) => (
                <ContextMenu.Item onSelect={() => open(thread().id)}>
                  <span class="sidebar-threads-card-icon" aria-hidden="true">
                    <ThreadTabIcon status={thread().status} unread={thread().unread} />
                  </span>
                  <ThreadTitle class="sidebar-threads-card-title" title={thread().title} />
                  <ThreadStatusText status={thread().status} unread={thread().unread} />
                  <ThreadTimeOrWait thread={thread()} class="sidebar-threads-card-time" />
                </ContextMenu.Item>
              )}
            </For>
          </ContextMenu.SubContent>
        </ContextMenu.Portal>
      </ContextMenu.Sub>
    </Show>
  );
}

export function SidebarAgentThreads(threadProps: {
  model: SidebarAgentThreadsModel;
  agentId: string;
  agentName: string;
  row: HTMLElement | undefined;
  menuOpen: boolean;
  facts?: JSX.Element;
  onCardChange?: ((open: boolean) => void) | undefined;
  onCardReadyChange?: ((ready: boolean) => void) | undefined;
}) {
  const { t } = useText();
  const { oneSidebar, props, sectionIsCollapsed } = useSidebarScope();
  const threads = createMemo(() => threadProps.model.threads(threadProps.agentId));
  const foldId = () => sidebarAgentThreadsId(threadProps.agentId);
  const openHere = () => !oneSidebar() || props.activeAgentId === threadProps.agentId;
  const expanded = () => openHere() && !sectionIsCollapsed(foldId());
  const empty = () => threads().length === 0 && !threadProps.model.hasDraft(threadProps.agentId);
  const cardReady = () => !expanded() && !empty();
  const startsHere = () => oneSidebar() && openHere() && threadProps.model.onNew !== undefined;
  const [card, setCard] = createSignal(false);
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
  };
  const close = () => {
    clear();
    setCard(false);
  };
  const arm = () => {
    clear();
    threadProps.model.load(threadProps.agentId);
    if (expanded()) return;
    openTimer = setTimeout(
      () => {
        if (cardReady() && !threadProps.menuOpen) setCard(true);
      },
      oneSidebar() ? ONE_SIDEBAR_NAME_TOOLTIP_OPEN_DELAY : CARD_OPEN_DELAY,
    );
  };
  const leave = () => {
    clear();
    closeTimer = setTimeout(() => setCard(false), CARD_CLOSE_DELAY);
  };

  createEffect(card, (open) => {
    threadProps.onCardChange?.(open);
  });
  createEffect(cardReady, (ready) => {
    threadProps.onCardReadyChange?.(ready);
  });
  createEffect(empty, (isEmpty) => {
    if (isEmpty) close();
  });
  onCleanup(() => {
    clear();
    threadProps.onCardChange?.(false);
    threadProps.onCardReadyChange?.(false);
  });
  createEffect(
    () => threadProps.menuOpen,
    (menuOpen) => {
      if (menuOpen) close();
    },
  );
  createEffect(
    () => threadProps.row,
    (row) => {
      if (!row) return;
      const load = () => threadProps.model.load(threadProps.agentId);
      row.addEventListener("pointerenter", arm);
      row.addEventListener("pointerleave", leave);
      row.addEventListener("focus", load);
      row.addEventListener("pointerdown", close);
      return () => {
        clear();
        row.removeEventListener("pointerenter", arm);
        row.removeEventListener("pointerleave", leave);
        row.removeEventListener("focus", load);
        row.removeEventListener("pointerdown", close);
      };
    },
  );

  return (
    <Show when={!empty() || startsHere()}>
      <Show when={openHere()}>
        <Button
          variant="ghost"
          class="sidebar-threads-toggle"
          data-open={expanded() ? "" : undefined}
          aria-expanded={expanded() ? "true" : "false"}
          aria-label={t("sidebar.threads.label", { name: threadProps.agentName })}
          title={expanded() ? t("sidebar.threads.hide") : t("sidebar.threads.show")}
          onClick={() => {
            close();
            props.onToggleSection(foldId());
          }}
        >
          <ChevronDown class="sidebar-threads-toggle-icon" aria-hidden="true" />
        </Button>
      </Show>
      <InlineThreads
        model={threadProps.model}
        agentId={threadProps.agentId}
        agentName={threadProps.agentName}
        threads={threads()}
        open={expanded()}
      />
      <ThreadCard
        model={threadProps.model}
        agentId={threadProps.agentId}
        agentName={threadProps.agentName}
        threads={threads()}
        open={card()}
        anchor={threadProps.row}
        onKeep={clear}
        onLeave={leave}
        onClose={close}
        facts={threadProps.facts}
      />
    </Show>
  );
}
