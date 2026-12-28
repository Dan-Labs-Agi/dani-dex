import {
  agentFastModeSettings,
  decodeAgentBackupModelSettings,
  decodeAgentBuiltinMemorySettings,
  decodeAgentFastModeSettings,
  decodeAgentHostSettings,
  decodeAgentNewChatSettings,
  decodeAgentPlanCardSettings,
  decodeAgentSpeedSettings,
} from "@dani-dex/contracts/ipc";
import { AGENT_BACKUP_MODELS_ROUTES } from "@dani-dex/contracts/team-protocol/agent-backup-models-v1";
import { AGENT_BUILTIN_MEMORY_ROUTES } from "@dani-dex/contracts/team-protocol/agent-builtin-memory-v1";
import { AGENT_FAST_MODE_ROUTES } from "@dani-dex/contracts/team-protocol/agent-fast-mode-v1";
import { AGENT_HOST_SETTINGS_ROUTES } from "@dani-dex/contracts/team-protocol/agent-host-settings-v1";
import { AGENT_NEW_CHAT_ROUTES } from "@dani-dex/contracts/team-protocol/agent-new-chat-v1";
import { AGENT_PLAN_CARD_ROUTES } from "@dani-dex/contracts/team-protocol/agent-plan-card-v1";
import { AGENT_SPEED_CAPABILITY, AGENT_SPEED_ROUTES } from "@dani-dex/contracts/team-protocol/agent-speed-v1";
import { runTeamEffect } from "@dani-dex/team-client";
import { getAgentAdminSettings, updateAgentAdminSettings } from "@dani-dex/team-client/team-admin-requests";
import type { TeamApiRequest } from "@dani-dex/team-client/team-api-requests";
import { currentText } from "@dani-dex/ui/text";
import { Effect } from "effect";
import type { RemoteAgentAdminCalls } from "../agents/remote-agent-admin";

export function createWebAgentAdminCalls(
  hostRequest: (serverId?: string) => TeamApiRequest,
  hostSupports: (capability: string) => boolean,
): RemoteAgentAdminCalls {
  return {
    getAgentHostSettings: (agentId, serverId) =>
      hostRequest(serverId)("POST", AGENT_HOST_SETTINGS_ROUTES.settings, decodeAgentHostSettings, { agentId }),
    updateAgentHostSettings: (input, serverId) =>
      hostRequest(serverId)("POST", AGENT_HOST_SETTINGS_ROUTES.update, decodeAgentHostSettings, { ...input }),
    getAgentBackupModels: (agentId, serverId) =>
      hostRequest(serverId)("POST", AGENT_BACKUP_MODELS_ROUTES.settings, decodeAgentBackupModelSettings, {
        agentId,
      }),
    updateAgentBackupModels: ({ agentId, backupModels }, serverId) =>
      hostRequest(serverId)("POST", AGENT_BACKUP_MODELS_ROUTES.update, decodeAgentBackupModelSettings, {
        agentId,
        backupModels: backupModels && {
          automatic: backupModels.automatic,
          order: backupModels.order.map(({ provider, model, providerAccountId }) => {
            const choice: Record<string, string> = { provider, model };
            if (providerAccountId !== undefined) choice.providerAccountId = providerAccountId;
            return choice;
          }),
        },
      }),
    getAgentNewChat: (agentId, serverId) =>
      hostRequest(serverId)("POST", AGENT_NEW_CHAT_ROUTES.settings, decodeAgentNewChatSettings, { agentId }),
    updateAgentNewChat: ({ agentId, allowNewChat }, serverId) =>
      hostRequest(serverId)("POST", AGENT_NEW_CHAT_ROUTES.update, decodeAgentNewChatSettings, {
        agentId,
        allowNewChat,
      }),
    getAgentPlanCard: (agentId, serverId) =>
      hostRequest(serverId)("POST", AGENT_PLAN_CARD_ROUTES.settings, decodeAgentPlanCardSettings, { agentId }),
    updateAgentPlanCard: ({ agentId, quickAcknowledgement }, serverId) =>
      hostRequest(serverId)("POST", AGENT_PLAN_CARD_ROUTES.update, decodeAgentPlanCardSettings, {
        agentId,
        quickAcknowledgement,
      }),
    getAgentBuiltinMemory: (agentId, serverId) =>
      hostRequest(serverId)("POST", AGENT_BUILTIN_MEMORY_ROUTES.settings, decodeAgentBuiltinMemorySettings, {
        agentId,
      }),
    updateAgentBuiltinMemory: ({ agentId, memory }, serverId) =>
      hostRequest(serverId)("POST", AGENT_BUILTIN_MEMORY_ROUTES.update, decodeAgentBuiltinMemorySettings, {
        agentId,
        memory,
      }),
    getAgentFastMode: async (agentId, serverId) =>
      hostSupports(AGENT_SPEED_CAPABILITY)
        ? agentFastModeSettings(
            await hostRequest(serverId)("POST", AGENT_SPEED_ROUTES.settings, decodeAgentSpeedSettings, { agentId }),
          )
        : hostRequest(serverId)("POST", AGENT_FAST_MODE_ROUTES.settings, decodeAgentFastModeSettings, { agentId }),
    updateAgentFastMode: async ({ agentId, fastMode, ultrafast }, serverId) => {
      if (hostSupports(AGENT_SPEED_CAPABILITY))
        return agentFastModeSettings(
          await hostRequest(serverId)("POST", AGENT_SPEED_ROUTES.update, decodeAgentSpeedSettings, {
            agentId,
            speed: fastMode ? (ultrafast ? "ultrafast" : "fast") : "standard",
          }),
        );
      if (ultrafast) throw new Error(currentText().t("error.agent.settingsLocalOnly"));
      return hostRequest(serverId)("POST", AGENT_FAST_MODE_ROUTES.update, decodeAgentFastModeSettings, {
        agentId,
        fastMode,
      });
    },
    getAgentAdminSettings: (agentId, serverId) =>
      runTeamEffect(
        getAgentAdminSettings(hostRequest(serverId), agentId).pipe(Effect.mapError((error) => error.cause)),
      ),
    updateAgentAdminSettings: (input, serverId) =>
      runTeamEffect(
        updateAgentAdminSettings(hostRequest(serverId), input).pipe(Effect.mapError((error) => error.cause)),
      ),
  };
}
