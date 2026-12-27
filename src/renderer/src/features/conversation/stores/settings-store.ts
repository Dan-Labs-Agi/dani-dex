import { isKnownAgentProvider } from "@dani-dex/contracts/agent-providers";
import type { AgentModelId, AgentProviderId, AgentReasoningEffort, UpdateAgentInput } from "@dani-dex/contracts/ipc";
import { AGENT_FAST_MODE_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-fast-mode-v1";
import { AGENT_SPEED_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-speed-v1";
import { findModelOption } from "@dani-dex/ui/components/provider-accounts";
import type {
  AgentRuntimeSettings,
  AgentRuntimeSettingsPatch,
} from "@dani-dex/ui/features/conversation/AgentSettingsPanel";
import { currentText } from "@dani-dex/ui/text";
import { createEffect, createSignal, untrack } from "solid-js";
import { serverSupportsCapability } from "../../servers/server-capabilities";
import { agentConversationKey } from "../conversation-keys";
import type { ConversationProps, ConversationTarget } from "../conversation-types";

function runtimeSettingsEqual(left: AgentRuntimeSettings, right: AgentRuntimeSettings): boolean {
  return (
    left.provider === right.provider && left.model === right.model && left.reasoningEffort === right.reasoningEffort
  );
}

function isCompleteRuntimeSettingsPatch(updates: AgentRuntimeSettingsPatch): updates is AgentRuntimeSettings {
  return "provider" in updates && "model" in updates;
}

interface SettingsStoreDeps {
  props: Pick<ConversationProps, "agent" | "server" | "modelOptions" | "agentStatus">;
  runtimeSettingsAttempts: Map<
    string,
    {
      generation: number;
      pending: boolean;
      settings: {
        provider: AgentProviderId;
        model: AgentModelId;
        reasoningEffort: AgentReasoningEffort;
      };
    }
  >;
  runtimeSettingsSaveTails: Map<string, Promise<boolean>>;
  settingsProvider: () => AgentProviderId;
  setSettingsProvider: (provider: AgentProviderId) => void;
  settingsModel: () => AgentModelId;
  setSettingsModel: (model: AgentModelId) => void;
  settingsReasoning: () => AgentReasoningEffort;
  setSettingsReasoning: (effort: AgentReasoningEffort) => void;
  setComposerError: (error: string | null, targetOverride?: ConversationTarget) => void;
  viewIsMounted: () => boolean;
  saveAgentPatch: (updates: Omit<UpdateAgentInput, "agentId">, targetAgentId?: string) => Promise<boolean>;
}

interface RuntimeSettingsSave {
  saved: boolean;
  refusal?: { error: unknown } | undefined;
}

export function createSettingsStore(deps: SettingsStoreDeps) {
  async function saveRuntimeSettings(
    settings: AgentRuntimeSettings,
    updates: AgentRuntimeSettingsPatch,
    errorMessage: string | null,
    targetAgentId = deps.props.agent?.id,
  ): Promise<RuntimeSettingsSave> {
    const agentId = targetAgentId;
    if (!agentId) return { saved: false };
    const serverId = deps.props.server?.id ?? "local";
    const target = { agentId, serverId };
    const settingsKey = agentConversationKey(serverId, agentId);
    const previousAttempt = deps.runtimeSettingsAttempts.get(settingsKey);
    const generation = (previousAttempt?.generation ?? 0) + 1;
    deps.runtimeSettingsAttempts.set(settingsKey, { generation, pending: true, settings });
    if (errorMessage) deps.setComposerError(null, target);

    const previousSave = deps.runtimeSettingsSaveTails.get(settingsKey);
    let releaseSave!: (baseValid: boolean) => void;
    const saveTail = new Promise<boolean>((resolve) => {
      releaseSave = resolve;
    });
    deps.runtimeSettingsSaveTails.set(settingsKey, saveTail);
    let saved = false;
    let refusal: RuntimeSettingsSave["refusal"];
    let baseValid = true;
    let abandoned = false;
    try {
      if (previousSave) baseValid = await previousSave;
      abandoned = !deps.viewIsMounted();
      const completePatch = isCompleteRuntimeSettingsPatch(updates);
      if (!abandoned && (baseValid || completePatch)) {
        try {
          saved = await deps.saveAgentPatch(updates, agentId);
        } catch (error) {
          refusal = { error };
        }
      }
      if (completePatch) baseValid = saved;
    } finally {
      releaseSave(baseValid);
      if (deps.runtimeSettingsSaveTails.get(settingsKey) === saveTail) {
        deps.runtimeSettingsSaveTails.delete(settingsKey);
      }
    }
    const latestAttempt = deps.runtimeSettingsAttempts.get(settingsKey);
    if (latestAttempt?.generation !== generation) return { saved: true };
    latestAttempt.pending = false;
    if (abandoned) return { saved: false };
    if (saved) {
      const activeAgent = deps.props.agent;
      if (activeAgent?.id === agentId) {
        const runtime = activeAgent.pendingRuntime ?? activeAgent;
        if (isKnownAgentProvider(runtime.provider)) deps.setSettingsProvider(runtime.provider);
        deps.setSettingsModel(runtime.model);
        deps.setSettingsReasoning(runtime.reasoningEffort);
      }
      return { saved: true };
    }

    const activeAgent = deps.props.agent;
    const currentSettings = {
      provider: deps.settingsProvider(),
      model: deps.settingsModel(),
      reasoningEffort: deps.settingsReasoning(),
    };
    if (activeAgent?.id !== agentId || !runtimeSettingsEqual(currentSettings, settings))
      return { saved: false, refusal };
    const runtime = activeAgent.pendingRuntime ?? activeAgent;
    if (isKnownAgentProvider(runtime.provider)) deps.setSettingsProvider(runtime.provider);
    deps.setSettingsModel(runtime.model);
    deps.setSettingsReasoning(runtime.reasoningEffort);
    if (errorMessage) {
      deps.setComposerError(refusal ? currentText().errorMessage(refusal.error, errorMessage) : errorMessage, target);
    }
    return { saved: false, refusal };
  }

  async function updateRuntimeSettings(
    agentId: string,
    settings: AgentRuntimeSettings,
    updates: AgentRuntimeSettingsPatch,
  ): Promise<boolean> {
    if (deps.props.agent?.id === agentId) {
      deps.setSettingsProvider(settings.provider);
      deps.setSettingsModel(settings.model);
      deps.setSettingsReasoning(settings.reasoningEffort);
    }
    const result = await saveRuntimeSettings(settings, updates, null, agentId);
    if (result.refusal) throw result.refusal.error;
    return result.saved;
  }

  async function selectModel(
    model: AgentModelId,
    provider: AgentProviderId,
    persist = true,
    reportComposerError = false,
    accountId?: string | null,
    preferredEffort?: AgentReasoningEffort,
  ): Promise<boolean> {
    const option = findModelOption(deps.props.modelOptions, deps.props.agentStatus.providers, provider, model);
    if (!option) return false;
    const preferred = preferredEffort ?? deps.settingsReasoning();
    const reasoningEffort = option.supportedReasoningEfforts.includes(preferred)
      ? preferred
      : option.defaultReasoningEffort;
    deps.setSettingsProvider(provider);
    deps.setSettingsModel(model);
    deps.setSettingsReasoning(reasoningEffort);
    if (!persist) return true;
    const result = await saveRuntimeSettings(
      { provider, model, reasoningEffort },
      accountId === undefined
        ? { provider, model, reasoningEffort }
        : { provider, model, reasoningEffort, providerAccountId: accountId },
      reportComposerError ? currentText().t("composer.error.changeModel") : null,
    );
    return result.saved;
  }

  async function selectAndConfirmModel(
    model: AgentModelId,
    provider: AgentProviderId,
    accountId?: string | null,
    reasoningEffort?: AgentReasoningEffort,
  ): Promise<boolean> {
    return selectModel(model, provider, true, true, accountId, reasoningEffort);
  }

  async function selectAndConfirmReasoning(effort: AgentReasoningEffort): Promise<boolean> {
    const option = findModelOption(
      deps.props.modelOptions,
      deps.props.agentStatus.providers,
      deps.settingsProvider(),
      deps.settingsModel(),
    );
    if (!option?.supportedReasoningEfforts.includes(effort)) return false;
    const settings = {
      provider: deps.settingsProvider(),
      model: deps.settingsModel(),
      reasoningEffort: effort,
    };
    deps.setSettingsReasoning(effort);
    const { saved } = await saveRuntimeSettings(
      settings,
      { reasoningEffort: effort },
      currentText().t("composer.error.changeEffort"),
    );
    return saved;
  }

  const [fastModeDraft, setFastModeDraft] = createSignal<{ agentId: string; fastMode: boolean; ultrafast: boolean }>();
  const fastMode = () => {
    const draft = fastModeDraft();
    return draft && draft.agentId === deps.props.agent?.id ? draft.fastMode : deps.props.agent?.fastMode === true;
  };
  const ultrafast = () => {
    const draft = fastModeDraft();
    return draft && draft.agentId === deps.props.agent?.id ? draft.ultrafast : deps.props.agent?.ultrafast === true;
  };
  const fastModeChange = () =>
    deps.props.server?.kind === "local" ||
    serverSupportsCapability(deps.props.server, AGENT_SPEED_CAPABILITY) ||
    serverSupportsCapability(deps.props.server, AGENT_FAST_MODE_CAPABILITY)
      ? (next: boolean, nextUltrafast: boolean) => requestFastMode(next, nextUltrafast)
      : undefined;
  const [fastModeConfirmation, setFastModeConfirmation] = createSignal<string>();
  function requestFastMode(next: boolean, nextUltrafast: boolean): void {
    const agentId = deps.props.agent?.id;
    if (next && agentId && deps.settingsProvider() === "claude") {
      setFastModeConfirmation(agentId);
      return;
    }
    void changeFastMode(next, nextUltrafast);
  }
  createEffect(
    () => deps.props.agent?.id,
    (agentId) => {
      if (agentId !== untrack(fastModeConfirmation)) setFastModeConfirmation(undefined);
    },
  );
  const fastModeConfirmationOpen = () => {
    const agentId = fastModeConfirmation();
    return agentId !== undefined && agentId === deps.props.agent?.id;
  };
  function confirmFastMode(): void {
    if (!fastModeConfirmationOpen()) return;
    setFastModeConfirmation(undefined);
    void changeFastMode(true, false);
  }
  function cancelFastModeConfirmation(): void {
    setFastModeConfirmation(undefined);
  }
  async function changeFastMode(next: boolean, nextUltrafast: boolean): Promise<void> {
    const agentId = deps.props.agent?.id;
    if (!agentId) return;
    const draft = { agentId, fastMode: next, ultrafast: next && nextUltrafast };
    setFastModeDraft(draft);
    deps.setComposerError(null);
    const { t, errorMessage } = currentText();
    let saved = false;
    let failure = t("composer.error.changeFastMode");
    try {
      saved = await deps.saveAgentPatch({ fastMode: next, ...(draft.ultrafast ? { ultrafast: true } : {}) }, agentId);
    } catch (error) {
      failure = errorMessage(error, failure);
    }
    if (fastModeDraft() !== draft) return;
    setFastModeDraft(undefined);
    if (!saved && deps.props.agent?.id === agentId) deps.setComposerError(failure);
  }

  let lastRuntimeSettingsSignature: string | undefined;
  createEffect(
    () => {
      const agent = deps.props.agent;
      if (!agent) return null;
      const queued = agent.pendingRuntime;
      return {
        signature: [
          agent.id,
          agent.provider,
          agent.model,
          agent.reasoningEffort,
          queued?.provider,
          queued?.model,
          queued?.reasoningEffort,
          queued?.providerAccountId,
        ].join("\u0000"),
        provider: queued?.provider ?? agent.provider,
        model: queued?.model ?? agent.model,
        reasoningEffort: queued?.reasoningEffort ?? agent.reasoningEffort,
      };
    },
    (agent) => {
      if (!agent) return;
      const pendingSettings = deps.runtimeSettingsAttempts.get(
        untrack(() => agentConversationKey(deps.props.server?.id ?? "local", deps.props.agent?.id ?? "")),
      );
      const provider = agent.provider;
      if (
        pendingSettings?.pending &&
        (!isKnownAgentProvider(provider) ||
          !runtimeSettingsEqual(pendingSettings.settings, {
            provider,
            model: agent.model,
            reasoningEffort: agent.reasoningEffort,
          }))
      ) {
        deps.setSettingsProvider(pendingSettings.settings.provider);
        deps.setSettingsModel(pendingSettings.settings.model);
        deps.setSettingsReasoning(pendingSettings.settings.reasoningEffort);
        return;
      }
      if (agent.signature === lastRuntimeSettingsSignature) return;
      lastRuntimeSettingsSignature = agent.signature;
      if (isKnownAgentProvider(provider)) deps.setSettingsProvider(provider);
      deps.setSettingsModel(agent.model);
      deps.setSettingsReasoning(agent.reasoningEffort);
    },
  );

  return {
    saveRuntimeSettings,
    updateRuntimeSettings,
    selectModel,
    selectAndConfirmModel,
    selectAndConfirmReasoning,
    changeFastMode,
    fastMode,
    ultrafast,
    fastModeChange,
    fastModeConfirmationOpen,
    confirmFastMode,
    cancelFastModeConfirmation,
  };
}
