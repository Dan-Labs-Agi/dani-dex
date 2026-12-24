import { composioLogoUrl } from "@dani-dex/contracts/composio-apps";
import { type AgentTask, LOCAL_SERVER_ID } from "@dani-dex/contracts/ipc";
import { documentColorScheme } from "@dani-dex/ui/document-color-scheme";
import { createAgentFolders } from "@dani-dex/ui/features/conversation/AgentFolders";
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

function StartStrip() {
  const { t } = useText();
  const { props } = useConversationViewScope();
  const access = createAgentFolderAccess(props);
  const folderSource = () => {
    const calls = access.calls();
    return calls && props.agent ? { agentId: props.agent.id, agentName: props.agent.name, calls } : undefined;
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
  const connectApps = () => (serverCanManageMcp(props.server) ? props.onOpenMarketplaceApp : undefined);
  return (
    <>
      <access.Picker />
      <Show when={access.calls() || connectApps()}>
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
          <Show when={connectApps()}>
            {(open) => <ConnectApps onOpen={() => open()({ appId: "composio", connect: true })} />}
          </Show>
        </div>
      </Show>
    </>
  );
}

function ConnectApps(props: { onOpen: () => void }) {
  const { props: view } = useConversationViewScope();
  const connected = createMemo(() => (view.server?.id === LOCAL_SERVER_ID ? connectedApps().connected : []));
  const apps = createMemo(() => {
    const dark = documentColorScheme() === "dark";
    const shown = connected().length > 0 ? connected() : connectedApps().offered;
    return shown.map(({ name, slug }) => ({ name, iconUrl: composioLogoUrl(slug, dark) }));
  });
  onSettled(() => {
    if (view.runtime) return;
    void readConnectedApps();
    const refresh = () => void readConnectedApps(true);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  });
  return <ComposerConnectApps apps={apps()} connected={connected().length > 0} onOpen={props.onOpen} />;
}
