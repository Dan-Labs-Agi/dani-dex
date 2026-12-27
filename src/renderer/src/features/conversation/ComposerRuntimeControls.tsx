import { foreignProvider, isKnownAgentProvider } from "@dani-dex/contracts/agent-providers";
import {
  type AgentModelId,
  type AgentProviderRef,
  type AgentReasoningEffort,
  agentAsksWhenTold,
  agentModes,
  agentModeUpdate,
  agentNextProviderAccountId,
  DEFAULT_PROVIDER_ACCOUNT_ID,
  providerDisplayName,
  workspaceAccessEnforced,
} from "@dani-dex/contracts/ipc";
import { reasoningLabel } from "@dani-dex/ui/components/ProviderModelPicker";
import { findModelOption, providerAccountName } from "@dani-dex/ui/components/provider-accounts";
import { ComposerModelPicker } from "@dani-dex/ui/features/conversation/ComposerModelPicker";
import { ComposerModeMenu } from "@dani-dex/ui/features/conversation/ComposerModeMenu";
import { useText } from "@dani-dex/ui/text";
import { Show, untrack } from "solid-js";
import { type ComposerControlsScope, useConversationViewScope } from "./conversation-scope";

interface BadgeRuntime {
  provider: AgentProviderRef;
  model: AgentModelId;
  reasoningEffort: AgentReasoningEffort;
  providerAccountId?: string | undefined;
}

interface ComposerControlProps {
  scope?: ComposerControlsScope | undefined;
}

export function ComposerModelControl(input: ComposerControlProps) {
  const { t } = useText();
  const scope: ComposerControlsScope = untrack(() => input.scope) ?? useConversationViewScope();
  const {
    agentActivity,
    fastMode,
    ultrafast,
    fastModeChange,
    props,
    runningTurnRuntime,
    selectAndConfirmModel,
    selectAndConfirmReasoning,
    settingsModel,
    settingsProvider,
    settingsReasoning,
  } = scope;
  const runningThreads = () => props.threads?.running ?? 0;
  const working = () => agentActivity() === "Working";
  const providerName = (provider: AgentProviderRef) =>
    isKnownAgentProvider(provider) ? providerDisplayName(provider) : String(provider);
  const accountId = (runtime: BadgeRuntime) => runtime.providerAccountId ?? DEFAULT_PROVIDER_ACCOUNT_ID;
  const accountName = (runtime: BadgeRuntime) =>
    providerAccountName(
      t,
      props.agentStatus?.providers?.find((status) => status.id === runtime.provider)?.accounts ?? [],
      accountId(runtime),
    );
  const runtimeLabel = (runtime: BadgeRuntime, other: BadgeRuntime) => {
    const parts = [
      findModelOption(props.modelOptions, props.agentStatus?.providers, runtime.provider, runtime.model)?.name ??
        runtime.model,
    ];
    if (runtime.provider !== other.provider) parts.unshift(providerName(runtime.provider));
    else if (accountId(runtime) !== accountId(other)) parts.unshift(accountName(runtime));
    if (runtime.reasoningEffort !== other.reasoningEffort) parts.push(reasoningLabel(runtime.reasoningEffort, t));
    return parts.join(" · ");
  };
  const pendingModel = () => {
    const agent = props.agent;
    if (!agent || !(working() || runningThreads() > 0)) return undefined;
    const running: BadgeRuntime = (working() ? runningTurnRuntime() : null) ?? agent;
    const next: BadgeRuntime = agent.pendingRuntime ?? {
      provider: settingsProvider(),
      model: settingsModel(),
      reasoningEffort: settingsReasoning(),
      providerAccountId: agent.providerAccountId,
    };
    if (
      running.provider === next.provider &&
      running.model === next.model &&
      running.reasoningEffort === next.reasoningEffort &&
      accountId(running) === accountId(next)
    )
      return undefined;
    return { running: runtimeLabel(running, next), next: runtimeLabel(next, running) };
  };
  return (
    <Show when={props.agent}>
      {(agent) => (
        <ComposerModelPicker
          pending={pendingModel()}
          picker={{
            provider: settingsProvider(),
            foreignProvider: foreignProvider(agent().provider),
            value: settingsModel(),
            reasoningEffort: settingsReasoning(),
            modelOptions: props.modelOptions,
            agentStatus: props.agentStatus,
            runtimeStatuses: props.providerRuntimeStatuses,
            customProviders: props.customProviders,
            customAgents: props.customAgents,
            onDownloadProvider: props.onDownloadProvider,
            onCancelProviderDownload: props.onCancelProviderDownload,
            onConnectProvider: props.onConnectProvider,
            canConnectProvider: props.canConnectProvider,
            onManageProviders: props.onManageProviders,
            disabledReason: t("conversation.header.modelsUnavailable"),
            accountChoice: true,
            providerAccountId: agentNextProviderAccountId(agent()),
            workspaceOnly: workspaceAccessEnforced(agent()),
            accountUsage: props.accountUsage,
            onChange: (model, provider, accountId, effort) =>
              void selectAndConfirmModel(model, provider, accountId, effort),
            onReasoningEffortChange: (effort) => void selectAndConfirmReasoning(effort),
            fastMode: fastMode(),
            ultrafast: ultrafast(),
            onFastModeChange: fastModeChange(),
          }}
        />
      )}
    </Show>
  );
}

export function ComposerModeControl(input: ComposerControlProps) {
  const { props }: ComposerControlsScope = untrack(() => input.scope) ?? useConversationViewScope();
  const provider = () => (props.agent && isKnownAgentProvider(props.agent.provider) ? props.agent.provider : undefined);
  return (
    <Show when={props.onUpdateAgentPermissions && props.agentMode}>
      {(mode) => (
        <ComposerModeMenu
          mode={mode()}
          modes={agentModes(
            provider(),
            props.agentStatus?.providers?.find((status) => status.id === provider())?.toolsUngated,
          )}
          asksWhenTold={agentAsksWhenTold(provider())}
          workspaceOnly={props.agent !== undefined && workspaceAccessEnforced(props.agent)}
          onChange={async (next) => {
            const agent = props.agent;
            if (agent) await props.onUpdateAgentPermissions?.(agentModeUpdate(agent.id, next));
          }}
        />
      )}
    </Show>
  );
}
