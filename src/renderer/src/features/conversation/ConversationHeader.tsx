import { ConversationHeader as SharedConversationHeader } from "@dani-dex/ui/features/conversation/ConversationHeader";
import { ThreadHeader } from "@dani-dex/ui/features/conversation/threads/ThreadHeader";
import { DRAFT_THREAD_ID, MAIN_THREAD_ID } from "@dani-dex/ui/features/conversation/threads/thread-types";
import { useText } from "@dani-dex/ui/text";
import { Show } from "solid-js";
import { actionToast } from "../../action-toast";
import { useConversationViewScope } from "./conversation-scope";

const loadAgentSettingsPanel = () => import("./AgentSettingsPanel");

export function ConversationHeader() {
  const { t } = useText();
  const {
    channel,
    props,
    setActiveRightPanel,
    sideThreadOpen,
    messagePins,
    replyJump,
    moveThreadToPanel,
    startNewThread,
  } = useConversationViewScope();
  const openMainChat = () => {
    const header = props.threads?.header;
    return header && sideThreadOpen() ? () => header.onOpen(MAIN_THREAD_ID) : undefined;
  };
  const titleSelected = () => (props.threads ? !sideThreadOpen() : undefined);
  const viewTaskId = () => (sideThreadOpen() ? (props.threads?.open?.id ?? DRAFT_THREAD_ID) : undefined);
  let pinOpens = 0;
  async function openPin(key: string): Promise<void> {
    const pin = messagePins.pin(key);
    if (!pin) return;
    const open = ++pinOpens;
    const opened =
      pin.taskId === null && !sideThreadOpen()
        ? await replyJump.jumpTo(pin.messageId)
        : ((await props.threads?.onOpenMessage(pin.taskId, pin.messageId)) ?? false);
    if (opened || open !== pinOpens) return;
    actionToast.error(t("chat.pins.missing"));
    messagePins.load();
  }
  const pinnedMessages = () => {
    if (!messagePins.available()) return undefined;
    return {
      pins: messagePins.items(viewTaskId()),
      agents: props.agents,
      onOpenChange: (open: boolean) => {
        if (open) messagePins.load();
      },
      onJump: (key: string) => void openPin(key),
      onUnpin: (key: string) => {
        const pin = messagePins.pin(key);
        if (pin) messagePins.set(pin.taskId ?? undefined, pin.messageId, false);
      },
    };
  };
  return (
    <SharedConversationHeader
      agent={props.agent}
      title={channel ? <channel.HeaderTitle onOpenSettings={() => setActiveRightPanel("settings")} /> : undefined}
      onSettingsIntent={() => void loadAgentSettingsPanel()}
      onOpenSettings={() => setActiveRightPanel("settings")}
      onOpenChat={openMainChat()}
      titleSelected={titleSelected()}
      remoteControl={
        props.remoteDesktopEnabled !== false && props.server?.kind === "remote"
          ? {
              enabled: Boolean(props.remoteDesktopSessionActive || props.server.state === "online"),
              active: Boolean(props.remoteDesktopSessionActive),
              visible: Boolean(props.remoteDesktopVisible),
              onOpen: (trigger) => {
                if (props.server) void props.onOpenRemoteDesktop(props.server.id, trigger);
              },
            }
          : undefined
      }
      threads={
        <Show when={props.threads}>
          {(threads) => <ThreadHeader {...threads().header} onNew={startNewThread} onMoveToSide={moveThreadToPanel} />}
        </Show>
      }
      pinnedMessages={pinnedMessages()}
    />
  );
}
