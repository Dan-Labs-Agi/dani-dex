import { Button, Plug } from "@dani-dex/ui";
import { createAgentFolders } from "@dani-dex/ui/features/conversation/AgentFolders";
import { ComposerFolderMenu } from "@dani-dex/ui/features/conversation/ComposerFolderMenu";
import { ComposerStackCard } from "@dani-dex/ui/features/conversation/ComposerStackCard";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, Show, untrack } from "solid-js";
import { usePlatform } from "../../platform";
import { serverCanManageMcp } from "../servers/server-capabilities";
import { createAgentFolderAccess, wideFolderAccess } from "./agent-folder-access";
import { chatAtStart, chatIsIdle } from "./chat-start";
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
  return (
    <Show when={currentChatConversationKey()} keyed>
      {(_conversation) => <ComposerStackCard when={shown()}>{() => <StartStrip />}</ComposerStackCard>}
    </Show>
  );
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
            {(open) => (
              <Button
                variant="ghost"
                size="xs"
                class="composer-strip-button composer-strip-apps"
                onClick={() => open()({ appId: "composio", connect: true })}
              >
                <Plug aria-hidden="true" />
                <span>{t("composer.connectApps")}</span>
              </Button>
            )}
          </Show>
        </div>
      </Show>
    </>
  );
}
