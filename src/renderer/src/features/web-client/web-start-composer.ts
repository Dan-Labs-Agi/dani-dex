import type { AgentStatus, HostProviderAccounts } from "@dani-dex/contracts/ipc";
import { createMemo, merge } from "solid-js";
import { withHostProfileAccount } from "../agents/host-provider-accounts";
import {
  agentWithAdminSettings,
  createRemoteAgentAdmin,
  type RemoteAgentAdminCalls,
  updateRemoteAgent,
} from "../agents/remote-agent-admin";
import type { ComposerControlsProps } from "../conversation/conversation-types";
import { createStartComposer, type StartComposerTarget } from "../tasks/start-composer";
import type { WebWorkspace } from "./web-client-context";

export type SharedWebComposerProps = Omit<
  ComposerControlsProps,
  "agent" | "activeTurnId" | "agentStatus" | "onUpdateAgent"
>;

interface WebStartComposerOptions {
  shared: SharedWebComposerProps;
  workspace: WebWorkspace;
  accounts: { host: () => HostProviderAccounts | null };
  calls: RemoteAgentAdminCalls;
  agentStatus: () => AgentStatus;
}

export function createWebStartComposer(start: StartComposerTarget, options: WebStartComposerOptions) {
  const { shared, workspace, accounts, calls } = options;
  const picked = createMemo(() => workspace.profiles().find((agent) => agent.id === start.agentId()));
  const admin = createRemoteAgentAdmin(
    () => {
      const agent = picked();
      return shared.server && agent
        ? { server: shared.server, agentId: agent.id, updatedAt: agent.updatedAt ?? null }
        : null;
    },
    () => calls,
  );
  const agent = createMemo(() => {
    const current = picked();
    const host = accounts.host();
    return current && agentWithAdminSettings(host ? withHostProfileAccount(current, host) : current, admin);
  });
  return createStartComposer(
    merge(shared, {
      get agent() {
        return agent();
      },
      get activeTurnId() {
        if (workspace.state.status !== "online") return null;
        return workspace.state.conversations[start.agentId()]?.page?.activeTurnId ?? null;
      },
      get agentStatus() {
        return options.agentStatus();
      },
      get agentAutoApproves() {
        return admin.autoApproves();
      },
      get threads() {
        return { running: start.runningThreads() };
      },
      onUpdateAgent: async (agentId: string, updates: Parameters<ComposerControlsProps["onUpdateAgent"]>[1]) => {
        await updateRemoteAgent(admin, { agentId, ...updates }, workspace.runtime.updateAgent);
        await workspace.refresh();
      },
      get onUpdateAgentPermissions() {
        return admin.settings() ? admin.update : undefined;
      },
    }),
    start,
  );
}
