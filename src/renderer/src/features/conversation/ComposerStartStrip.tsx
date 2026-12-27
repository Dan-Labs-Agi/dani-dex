import { type AgentTask, LOCAL_SERVER_ID } from "@dani-dex/contracts/ipc";
import { type AgentFolderCalls, createAgentFolders } from "@dani-dex/ui/features/conversation/AgentFolders";
import { ComposerConnectApps } from "@dani-dex/ui/features/conversation/ComposerConnectApps";
import { ComposerFolderMenu } from "@dani-dex/ui/features/conversation/ComposerFolderMenu";
import { ComposerStackCard } from "@dani-dex/ui/features/conversation/ComposerStackCard";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, onSettled, Show, untrack } from "solid-js";
import { connectedApps, readConnectedApps, refreshConnectedApps } from "../../connected-apps";
import { usePlatform } from "../../platform";
import { serverCanManageMcp } from "../servers/server-capabilities";
import { createAgentFolderAccess, wideFolderAccess } from "./agent-folder-access";
import { chatAtStart, chatIsIdle, type ThreadChat, threadAtStart } from "./chat-start";
import { useConversationViewScope } from "./conversation-scope";
import type { ComposerControlsProps } from "./conversation-types";

export function ComposerStartStrip() {
  const platform = usePlatform();
  const scope = useConversationViewScope();
  const { channel, currentChatConversationKey, props } = scope;
  const shown = createMemo(
    () =>
      platform.chatWindow === null &&
      !channel &&
      props.agent !== undefined &&
      props.loaded &&
      chatIsIdle(scope) &&
      chatAtStart(scope),
  );
  createEffect(
    () => props.skillsMarketplaceOpen === true,
    (open, before) => {
      if (before && !open) refreshConnectedApps();
    },
  );
  return (
    <Show when={currentChatConversationKey()} keyed>
      {(_conversation) => <ComposerStackCard when={shown()}>{() => <StartStrip />}</ComposerStackCard>}
    </Show>
  );
}

const startStrip = () => <StartStrip />;

export function useThreadStartStrip(
  task: () => AgentTask | null | undefined,
  chat: () => ThreadChat | undefined,
): () => typeof startStrip | undefined {
  const platform = usePlatform();
  const shown = createMemo(() => {
    const open = task();
    return platform.chatWindow === null && open !== undefined && threadAtStart(open, chat());
  });
  return () => (shown() ? startStrip : undefined);
}

export function StartStrip(input: {
  view?: ComposerControlsProps | undefined;
  folderCalls?: ((calls: AgentFolderCalls) => AgentFolderCalls) | undefined;
}) {
  const { t } = useText();
  const props: ComposerControlsProps = untrack(() => input.view) ?? useConversationViewScope().props;
  const access = createAgentFolderAccess(props);
  const folderSource = () => {
    const calls = access.calls();
    if (!calls || !props.agent) return undefined;
    return { agentId: props.agent.id, agentName: props.agent.name, calls: input.folderCalls?.(calls) ?? calls };
  };
  const folders = createAgentFolders(folderSource);
  const loadKey = createMemo(() =>
    access.calls()
      ? [
          props.server?.id,
          props.agent?.id,
          ...(props.agent?.additionalFolders ?? []),
          "",
          ...(props.agent?.excludedFolders ?? []),
        ].join("\n")
      : "",
  );
  createEffect(
    () => {
      loadKey();
      return untrack(folderSource);
    },
    (source) => folders.load(source, true),
  );
  const otherFolders = createMemo(() =>
    props.agents.flatMap((agent) => (agent.id === props.agent?.id ? [] : (agent.additionalFolders ?? []))),
  );
  const accessNote = () => {
    const wide = props.agent && wideFolderAccess(props.agent, props.agentAutoApproves);
    if (!props.agent || !wide) return undefined;
    return t("agentSettings.folders.wideAccess", {
      access: t(wide === "ask" ? "agentSettings.access.ask" : "agentSettings.access.full"),
      agent: props.agent.name,
      workspace: t("agentSettings.access.workspace"),
    });
  };
  const openAppList = () => (serverCanManageMcp(props.server) ? props.onOpenMarketplace : undefined);
  return (
    <>
      <access.Picker />
      <Show when={access.calls() || openAppList()}>
        <div class="composer-strip">
          <Show when={access.calls()}>
            <ComposerFolderMenu
              folders={folders}
              agentName={props.agent?.name ?? ""}
              accessNote={accessNote()}
              otherFolders={otherFolders()}
              onOpen={() => {
                if (props.server?.kind === "remote" || folders.state.list === null) folders.load(folderSource());
              }}
            />
          </Show>
          <Show when={openAppList()}>{(open) => <ConnectApps view={props} onOpen={() => open()()} />}</Show>
        </div>
      </Show>
    </>
  );
}

function ConnectApps(props: { view: Pick<ComposerControlsProps, "server" | "runtime">; onOpen: () => void }) {
  const connected = createMemo(() => (props.view.server?.id === LOCAL_SERVER_ID ? connectedApps().connected : []));
  const apps = () => (connected().length > 0 ? connected() : connectedApps().offered);
  onSettled(() => {
    if (props.view.runtime) return;
    void readConnectedApps();
    const refresh = () => void readConnectedApps(true);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  });
  return <ComposerConnectApps apps={apps()} connected={connected().length > 0} onOpen={props.onOpen} />;
}
