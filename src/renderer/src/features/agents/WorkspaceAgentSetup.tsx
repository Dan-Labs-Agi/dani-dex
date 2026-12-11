import {
  type ClientAgentModelOption,
  FREE_ROUTE_ENDPOINT,
  FREE_ROUTE_MODEL_ID,
  FREE_ROUTE_PROVIDER,
  isKnownAgentProvider,
} from "@openbot/contracts/ipc";
import { TEAM_AGENT_CREATE_MODEL_CAPABILITY } from "@openbot/contracts/team-protocol/current";
import { PROVIDER_ACCOUNTS_CAPABILITY } from "@openbot/contracts/team-protocol/provider-accounts-v1";
import {
  type CreationModelChoice,
  resolveCreationModel,
} from "@openbot/ui/features/agents/agent-creation-model";
import { FIRST_AGENT_SUGGESTIONS, FirstAgentSetup } from "@openbot/ui/features/agents/FirstAgentSetup";
import { createEffect, createMemo } from "solid-js";
import { useProviders } from "../../providers";
import { useAuth } from "../account/account-context";
import { useCustomAgents } from "../custom-agents/custom-agents-context";
import { FREE_PROVIDER } from "../onboarding/onboarding-provider-rows";
import { useSetup } from "../onboarding/onboarding-context";
import { serverCanAdminister } from "../servers/server-capabilities";
import { useServerSettings } from "../servers/server-settings";
import { useServers } from "../servers/servers-context";
import { useAgentActions } from "./agent-actions";
import { useAgents } from "./agents-context";
import { withHostAccountUsage } from "./host-provider-accounts";

/**
 * Model 1 as the form should default to it. The picker's row for a free route is a route, not a listed model, so it
 * exists whether or not the harness has listed the endpoint; the form has to name the same id, or a first agent
 * created through the free path runs on whichever model the provider happened to list first. Held in memory for the
 * life of the form and never written to onboarding state.
 */
function namesAnotherProvider(modelId: string): boolean {
  return /^[a-z][a-z0-9-]*:/u.test(modelId) && !modelId.startsWith("custom:");
}

function freeRouteChoice(options: readonly ClientAgentModelOption[]): CreationModelChoice {
  const listed = options.find((option) => option.id === FREE_ROUTE_MODEL_ID);
  return {
    provider: listed && isKnownAgentProvider(listed.provider) ? listed.provider : "dani",
    model: FREE_ROUTE_MODEL_ID,
  };
}

export function WorkspaceAgentSetup() {
  const {
    agentList,
    agentSetupDraft,
    setAgentSetupDraft,
    agentSetupModelTouched,
    setAgentSetupModelTouched,
    agentSetupError,
    creatingAgent,
    cancelAgentSetup,
    modelOptions,
    agentStatus,
    serverSetupChoice,
    hostAccountLimits,
    developmentCreation,
  } = useAgents();
  const { createAgent } = useAgentActions();
  const { setupState } = useSetup();
  const { customAgents } = useCustomAgents();
  const { activeServer, activeServerSupportsCapability } = useServers();
  const {
    providerRuntimeStatuses,
    providerRuntimeDownloadsAvailable,
    downloadProviderRuntime,
    cancelProviderRuntimeDownload,
    connectProvider,
    providerAdminServerId,
    activeCustomProviders,
  } = useProviders();
  const { openServerSettings } = useServerSettings();
  const auth = useAuth();
  const accountChoice = createMemo(() => serverCanAdminister(activeServer(), PROVIDER_ACCOUNTS_CAPABILITY));
  const localProviderDownloads = createMemo(
    () => activeServer()?.kind === "local" && providerRuntimeDownloadsAvailable(),
  );
  const manageProviders = createMemo(() => activeServer()?.kind === "local" || providerAdminServerId() !== undefined);
  const openProviderSettings = (trigger: HTMLElement) => {
    const server = activeServer();
    if (server) openServerSettings(server.id, trigger, "providers");
  };
  const createModelSupported = createMemo(
    () => activeServer()?.kind !== "remote" || activeServerSupportsCapability(TEAM_AGENT_CREATE_MODEL_CAPABILITY),
  );
  /** The free path registers this endpoint, so its presence is what says the user came in through the free row. */
  const freeRoute = createMemo(
    () => activeCustomProviders()?.some((provider) => provider.id === FREE_ROUTE_ENDPOINT) ?? false,
  );
  createEffect(
    () => ({
      touched: agentSetupModelTouched(),
      setup: serverSetupChoice() ?? setupState(),
      options: modelOptions(),
      status: agentStatus(),
      development: developmentCreation(),
      draft: agentSetupDraft(),
      free: freeRoute(),
    }),
    ({ touched, setup, options, status, development, draft, free }) => {
      if (touched) return;
      const unset = !setup?.preferredProvider && !setup?.preferredModel;
      // A free-path profile records the provider its routes answer under and no model, so "nothing recorded" is false
      // on exactly the profile this default is for. A recorded model is always kept, and any other recorded provider
      // is a paid route the user chose, which leaves the resolution below untouched.
      const freePath =
        free &&
        !setup?.preferredModel &&
        (!setup?.preferredProvider ||
          setup.preferredProvider === FREE_PROVIDER ||
          setup.preferredProvider === FREE_ROUTE_PROVIDER);
      const resolved = freePath ? freeRouteChoice(options) : resolveCreationModel(setup, options, status, development);
      // Which inputs the free-path default saw and which path it took. A warning, not an info line, because the main
      // logger forwards renderer warnings into the app log; a packaged build has no terminal on the page.
      console.warn(
        `agent-setup model resolution ${JSON.stringify({
          touched,
          free,
          unset,
          preferredProvider: setup?.preferredProvider ?? null,
          preferredModel: setup?.preferredModel ?? null,
          endpoints: (activeCustomProviders() ?? []).map((provider) => provider.id),
          optionProviders: [...new Set(options.map((option) => option.provider))],
          path: freePath ? "free-route" : "resolve",
          resolved: resolved ? `${resolved.provider} ${resolved.model}` : null,
        })}`,
      );
      // The provider lists its own models, and some of them name another provider inside the id. Nothing under this
      // provider resolves one of those, so a default that lands on one is refused here, where the reason is visible,
      // instead of failing later as a resolution error with no cause attached. A model the user picked is not
      // touched: this runs only while the model is untouched.
      if (resolved && resolved.provider === FREE_ROUTE_PROVIDER && namesAnotherProvider(resolved.model)) {
        console.warn(
          `agent-setup refused a default model that names another provider: ${resolved.model} under ${resolved.provider}`,
        );
        return;
      }
      if (!resolved) return;
      if (
        draft.provider === resolved.provider &&
        draft.model === resolved.model &&
        draft.reasoningEffort === resolved.reasoningEffort
      )
        return;
      setAgentSetupDraft({
        ...draft,
        provider: resolved.provider,
        model: resolved.model,
        reasoningEffort: resolved.reasoningEffort,
      });
    },
  );

  return (
    <FirstAgentSetup
      value={agentSetupDraft()}
      suggestions={FIRST_AGENT_SUGGESTIONS}
      mode={agentList().length === 0 ? "first" : "additional"}
      submitting={creatingAgent()}
      error={agentSetupError()}
      modelOptions={createModelSupported() ? modelOptions() : undefined}
      agentStatus={agentStatus()}
      accountChoice={accountChoice()}
      accountUsage={accountChoice() ? withHostAccountUsage(auth.accountUsage(), hostAccountLimits()) : undefined}
      runtimeStatuses={localProviderDownloads() ? providerRuntimeStatuses() : undefined}
      customProviders={activeCustomProviders()}
      customAgents={activeServer()?.kind === "local" ? customAgents() : undefined}
      onDownloadProvider={localProviderDownloads() ? downloadProviderRuntime : undefined}
      onCancelProviderDownload={localProviderDownloads() ? cancelProviderRuntimeDownload : undefined}
      onConnectProvider={localProviderDownloads() ? connectProvider : undefined}
      onAddCustomProvider={manageProviders() ? openProviderSettings : undefined}
      onManageProviders={manageProviders() ? openProviderSettings : undefined}
      onChange={(next) => {
        const current = agentSetupDraft();
        if (
          next.provider !== current.provider ||
          next.model !== current.model ||
          next.reasoningEffort !== current.reasoningEffort ||
          next.providerAccountId !== current.providerAccountId
        )
          setAgentSetupModelTouched(true);
        setAgentSetupDraft(next);
      }}
      onSubmit={createAgent}
      onCancel={agentList().length > 0 ? cancelAgentSetup : undefined}
    />
  );
}
