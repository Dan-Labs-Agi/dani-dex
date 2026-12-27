import { type AgentProviderId, isKeyOnlyProvider } from "@dani-dex/contracts/agent-providers";
import {
  DEFAULT_AGENT_ACCESS,
  type UpdateAgentAdminSettingsInput,
  type UpdateAgentInput,
} from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import { createEffect, createMemo } from "solid-js";
import { useProviders } from "../../providers";
import { useTurns } from "../../turns";
import { useAuth } from "../account/account-context";
import { useAgents } from "../agents/agents-context";
import { agentsPort } from "../agents/agents-port";
import { withHostAccountUsage } from "../agents/host-provider-accounts";
import { agentWithAdminSettings, createRemoteAgentAdmin, updateRemoteAgent } from "../agents/remote-agent-admin";
import { useCustomAgents } from "../custom-agents/custom-agents-context";
import { useServerSettings } from "../servers/server-settings";
import { useServers } from "../servers/servers-context";
import { useSettings } from "../settings/settings-context";
import type { ComposerControlsProps } from "./conversation-types";

export function createAgentComposerProps(target: () => AgentProfile | undefined) {
  const { activeServer } = useServers();
  const { openServerSettings } = useServerSettings();
  const { skillsMarketplaceOpen, setSkillsMarketplaceOpen, agentAutoApproves, agentModeOf } = useSettings();
  const {
    providerRuntimeStatuses,
    providerRuntimeDownloadsAvailable,
    downloadProviderRuntime,
    cancelProviderRuntimeDownload,
    providerAdminServerId,
    connection,
    activeCustomProviders,
  } = useProviders();
  const { customAgents } = useCustomAgents();
  const { agentStatus, hostAccountLimits, agentList, userPausedAgentIds, modelOptions, updateAgent } = useAgents();
  const { activeTurns, approvalControls } = useTurns();
  const auth = useAuth();
  const local = () => activeServer()?.kind === "local";

  const remoteAgentAdmin = createRemoteAgentAdmin(() => {
    const server = activeServer();
    const agent = target();
    return server && agent ? { server, agentId: agent.id, updatedAt: agent.updatedAt ?? null } : null;
  });
  const agent = createMemo(() => {
    const current = target();
    return current && agentWithAdminSettings(current, remoteAgentAdmin);
  });

  async function updatePermissions(input: UpdateAgentAdminSettingsInput): Promise<void> {
    if (local()) await agentsPort().agent.updateAgentAdminSettings(input);
    else {
      await remoteAgentAdmin.update(input);
      const settings = remoteAgentAdmin.settings();
      if (settings && target()?.id === input.agentId) approvalControls.adoptSettings(input.agentId, settings);
    }
  }
  createEffect(
    () => {
      const agentId = target()?.id;
      return { agentId, settings: agentId === undefined ? undefined : approvalControls.settingsOf(agentId) };
    },
    ({ agentId, settings }, previous) => {
      if (agentId === undefined || settings === undefined) return;
      if (previous?.agentId === agentId && previous.settings !== settings) remoteAgentAdmin.adopt(agentId, settings);
    },
  );

  const mode = () => {
    const current = agent();
    if (!current || !local()) return undefined;
    const chosen = agentModeOf(current.id);
    return (current.access ?? DEFAULT_AGENT_ACCESS) === "workspace" && chosen !== "plan" ? "auto" : chosen;
  };

  async function update(agentId: string, updates: Omit<UpdateAgentInput, "agentId">): Promise<void> {
    if (local()) return updateAgent(agentId, updates);
    await updateRemoteAgent(remoteAgentAdmin, { agentId, ...updates }, ({ agentId: id, ...rest }) =>
      updateAgent(id, rest),
    );
  }

  const providerDownloads = createMemo(
    () => (local() || providerAdminServerId() !== undefined) && providerRuntimeDownloadsAvailable(),
  );
  const connectProvider = async (provider: AgentProviderId) => {
    const server = activeServer();
    if (isKeyOnlyProvider(provider) && server) openServerSettings(server.id, null, "providers");
    else await connection.connect(provider, "composer");
  };
  const openProviderSettings = (trigger: HTMLElement) => {
    const server = activeServer();
    if (server) openServerSettings(server.id, trigger, "providers");
  };

  const props: ComposerControlsProps = {
    get server() {
      return activeServer();
    },
    get agent() {
      return agent();
    },
    get agents() {
      return agentList();
    },
    get mentionAgents() {
      return agentList().filter((listed) => !userPausedAgentIds().has(listed.id));
    },
    get activeTurnId() {
      const current = target();
      return current ? activeTurns()[current.id] : null;
    },
    get agentStatus() {
      return agentStatus();
    },
    get modelOptions() {
      return modelOptions();
    },
    get accountUsage() {
      return withHostAccountUsage(auth.accountUsage(), hostAccountLimits());
    },
    get providerRuntimeStatuses() {
      return providerDownloads() ? providerRuntimeStatuses() : undefined;
    },
    get customProviders() {
      return activeCustomProviders();
    },
    get customAgents() {
      return local() ? customAgents() : undefined;
    },
    get onDownloadProvider() {
      return providerDownloads() ? downloadProviderRuntime : undefined;
    },
    get onCancelProviderDownload() {
      return providerDownloads() ? cancelProviderRuntimeDownload : undefined;
    },
    get onConnectProvider() {
      return (local() && providerRuntimeDownloadsAvailable()) || providerAdminServerId() ? connectProvider : undefined;
    },
    canConnectProvider: (provider) => connection.connectKind(provider) !== null,
    get onManageProviders() {
      return local() || providerAdminServerId() !== undefined ? openProviderSettings : undefined;
    },
    get agentMode() {
      return mode();
    },
    get agentAutoApproves() {
      return local() ? agentAutoApproves(target()?.id ?? "") : remoteAgentAdmin.autoApproves();
    },
    onUpdateAgent: update,
    get onUpdateAgentPermissions() {
      return local() || remoteAgentAdmin.settings() !== null ? updatePermissions : undefined;
    },
    onOpenMarketplace: () => setSkillsMarketplaceOpen(true),
    get skillsMarketplaceOpen() {
      return skillsMarketplaceOpen();
    },
  };
  return { remoteAgentAdmin, connectProvider, props };
}
