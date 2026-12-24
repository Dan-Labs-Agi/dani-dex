import { agentProviderDescriptor, isKnownAgentProvider } from "@dani-dex/contracts/agent-providers";
import { type AgentPermissionLevel, agentPermissionLevel, DEFAULT_AGENT_ACCESS } from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import type { AgentFolderCalls } from "@dani-dex/ui/features/conversation/AgentFolders";
import { type HostFolderPick, HostFolderPicker } from "@dani-dex/ui/features/conversation/HostFolderPicker";
import { useText } from "@dani-dex/ui/text";
import { createMemo, createSignal } from "solid-js";
import { serverCanAdminister } from "../servers/server-capabilities";
import {
  agentFolderCalls,
  browseHostFolders,
  type HostFolderPickFn,
  remoteAgentFolderCalls,
} from "./agent-folders-port";
import type { ConversationProps } from "./conversation-types";

export function wideFolderAccess(
  agent: Pick<AgentProfile, "access" | "provider">,
  autoApprove = true,
): Exclude<AgentPermissionLevel, "workspace"> | null {
  if (isKnownAgentProvider(agent.provider) && agentProviderDescriptor(agent.provider).foldersInFullAccess) return null;
  const level = agentPermissionLevel({ access: agent.access ?? DEFAULT_AGENT_ACCESS, autoApprove });
  return level === "workspace" ? null : level;
}

export function createAgentFolderAccess(props: Pick<ConversationProps, "runtime" | "server" | "agent">) {
  const { t } = useText();
  const localCalls = agentFolderCalls();
  const [folderPick, setFolderPick] = createSignal<
    (HostFolderPick & { serverId: string; agentId: string; done: (path: string | null) => void }) | null
  >(null);
  const finishFolderPick = (path: string | null) => {
    const pick = folderPick();
    setFolderPick(null);
    pick?.done(path);
  };
  const webFolderApi = createMemo(() => props.runtime?.agentFolders);
  const folderServerId = createMemo(() => {
    if (props.runtime) return webFolderApi() ? props.server?.id : undefined;
    return props.server?.kind === "remote" && serverCanAdminister(props.server, "agent-folders-v1")
      ? props.server.id
      : undefined;
  });
  const calls = createMemo((): AgentFolderCalls | undefined => {
    if (!props.runtime && props.server?.kind === "local") return localCalls;
    const serverId = folderServerId();
    if (serverId === undefined) return undefined;
    const api = webFolderApi();
    const pick: HostFolderPickFn = (agentId, mode, start) =>
      new Promise((done) => {
        folderPick()?.done(null);
        const agentName = props.agent?.id === agentId ? props.agent.name : "";
        setFolderPick({ mode, agentName, start, serverId, agentId, done });
      });
    return remoteAgentFolderCalls(serverId, pick, api);
  });
  const browsePickFolders = (path: string | null) => {
    const pick = folderPick();
    if (!pick) return Promise.reject(new Error(t("agentSettings.folders.browse.failed")));
    return browseHostFolders(pick.serverId, pick.agentId, path, webFolderApi());
  };
  return {
    calls,
    Picker: () => <HostFolderPicker request={folderPick()} browse={browsePickFolders} onDone={finishFolderPick} />,
  };
}
