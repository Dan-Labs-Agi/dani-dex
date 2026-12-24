import {
  type AgentAccess,
  type AgentAdminSettings,
  type AgentSummary,
  type ApprovalAutomationPreference,
  agentAutoApprovalEnabled,
  DEFAULT_AGENT_ACCESS,
  DEFAULT_APPROVAL_AUTOMATION_PREFERENCE,
  heldAgentMode,
  type UpdateAgentAdminSettingsInput,
} from "@dani-dex/contracts/ipc";

export function createMockAgentPermissions(
  findAgent: (agentId: string) => Pick<AgentSummary, "access"> | undefined,
  saveAccess: (agentId: string, access: AgentAccess) => void,
) {
  let preference: ApprovalAutomationPreference = structuredClone(DEFAULT_APPROVAL_AUTOMATION_PREFERENCE);
  const listeners = new Set<(preference: ApprovalAutomationPreference) => void>();

  const getAgentAdminSettings = async (agentId: string): Promise<AgentAdminSettings> => {
    const agent = findAgent(agentId);
    if (!agent) throw new Error("Agent not found");
    return {
      access: agent.access ?? DEFAULT_AGENT_ACCESS,
      autoApprove: agentAutoApprovalEnabled(preference, agentId),
      autoApproveLocked: false,
    };
  };

  return {
    approvals: {
      getApprovalAutomation: async () => structuredClone(preference),
      onApprovalAutomation: (listener: (preference: ApprovalAutomationPreference) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    settings: {
      getAgentAdminSettings,
      updateAgentAdminSettings: async ({ agentId, access, autoApprove, mode }: UpdateAgentAdminSettingsInput) => {
        if (!findAgent(agentId)) throw new Error("Agent not found");
        if (access !== undefined) saveAccess(agentId, access);
        if (autoApprove !== undefined) {
          const held = heldAgentMode(mode);
          const modes = { ...preference.modes };
          delete modes[agentId];
          if (held) modes[agentId] = held;
          preference = {
            ...preference,
            autoApproveOverrides: { ...preference.autoApproveOverrides, [agentId]: autoApprove && held === null },
            modes,
          };
          for (const listener of listeners) listener(structuredClone(preference));
        }
        return getAgentAdminSettings(agentId);
      },
    },
  };
}
