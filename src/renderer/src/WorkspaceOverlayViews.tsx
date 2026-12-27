import type { AddedAgent, McpSignInState, ServerSummary } from "@dani-dex/contracts/ipc";
import type { MarketplaceListingLink } from "@dani-dex/contracts/marketplace-links";
import type { InstallTeamBlueprintResult } from "@dani-dex/contracts/team-blueprint";
import { AGENT_PERSONAS_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-personas-v1";
import { MAC_APPS_LIMIT_CAPABILITY } from "@dani-dex/contracts/team-protocol/mac-apps-limit-v1";
import type { BrowserViewRuntime } from "@dani-dex/ui/features/browser/BrowserLiveView";
import type { MarketplaceAppsBlock } from "@dani-dex/ui/features/marketplace/marketplace-model";
import type { ComponentProps } from "@solidjs/web";
import { createEffect, createMemo, createSignal, Loading, omit, Show } from "solid-js";
import type { AgentTemplateInstallCalls } from "./features/agent-templates/agent-templates-port";
import { ChannelCreateDialog } from "./features/channels/ChannelCreateDialog";
import { useChannels } from "./features/channels/channels-context";
import {
  type DistributionLauncherOptions,
  distributionServer,
  postizApp,
} from "./features/channels/DistributionLauncher";
import { hasDistributionConnection } from "./features/channels/distribution-connection";
import { type DistributionRun, distributionGrantCommand } from "./features/channels/distribution-launch";
import type { ConnectorRegistry } from "./features/connectors/connector-registry";
import { useConversationController } from "./features/conversation/conversation-controller-context";
import { conversationPort } from "./features/conversation/conversation-port";
import type { ServerStorageOptions } from "./features/files/ServerStoragePanel";
import { canManageStorage, serverHasBackgroundProcesses, serverHasStorage } from "./features/files/storage-usage";
import type { ServerSettingsModalProps } from "./features/servers/ServerSettingsModal";
import type { ServerUpdateOptions } from "./features/servers/ServerUpdatePanel";
import {
  remoteAdminServer,
  remoteUpdateServer,
  serverCanAdminister,
  serverCanManageMcp,
  serverRoleCanAdminister,
  serverSupportsCapability,
} from "./features/servers/server-capabilities";
import type { MarketplaceCalls } from "./features/settings/marketplace-calls";
import { desktopMarketplaceCalls } from "./features/settings/marketplace-calls";
import type { MarketplaceAgentRow } from "./features/settings/marketplace-controller-types";
import {
  loadMarketplacePlugins,
  marketplacePlugins,
  marketplacePluginsForServer,
} from "./features/settings/marketplace-plugin-source";
import {
  AgentTemplateInstall,
  GlobalSearch,
  JoinServerDialog,
  MarketplaceModal,
  ServerSettingsModal,
} from "./lazy-views";

export function JoinServerOverlay(props: { open: boolean } & ComponentProps<typeof JoinServerDialog>) {
  const dialog = omit(props, "open");
  return (
    <Show when={props.open}>
      <Loading>
        <JoinServerDialog {...dialog} />
      </Loading>
    </Show>
  );
}

export function MarketplaceOverlay(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClose: () => void;
  server: ServerSummary | undefined;
  agents: readonly MarketplaceAgentRow[];
  activeAgentId: string;
  composerAvailable: boolean;
  onOpenAgent: (agentId: string) => void;
  onAgentInstalled: (agent: AddedAgent, serverId?: string) => void | Promise<void>;
  onTeamInstalled?: ((team: InstallTeamBlueprintResult) => void) | undefined;
  pluginSlug?: string | null | undefined;
  pluginConnect?: boolean | undefined;
  onPluginSlugConsumed: () => void;
  marketplaceListing?: MarketplaceListingLink | null | undefined;
  onMarketplaceListingConsumed?: (() => void) | undefined;
  connectors?: ConnectorRegistry | undefined;
  calls?: MarketplaceCalls | undefined;
  browserRuntime?: BrowserViewRuntime | undefined;
  macOS?: boolean | undefined;
  mcpToolRuntimeNote?: string | null | undefined;
  mcpSignInRequest?: string | null | undefined;
  onMcpSignInRequestHandled?: (() => void) | undefined;
  onMcpSignIns?: ((serverId: string, states: Readonly<Record<string, McpSignInState>>) => void) | undefined;
}) {
  const controller = useConversationController();
  const manage = createMemo(() => serverCanAdminister(props.server, "skills-admin-v1"));
  const pluginServerId = createMemo(() => (serverCanManageMcp(props.server) ? props.server.id : undefined));
  const pluginHostName = createMemo(() =>
    props.server?.kind === "remote" && serverCanManageMcp(props.server) ? props.server.name : undefined,
  );
  const pluginSignInRelay = createMemo(
    () => props.server?.kind === "remote" && serverSupportsCapability(props.server, "sign-in-relay-v1"),
  );
  const pluginHostView = createMemo(() =>
    props.server?.kind === "remote" &&
    serverSupportsCapability(props.server, "mcp-sign-in-v1") &&
    serverSupportsCapability(props.server, "browser-view")
      ? {
          runtime: props.browserRuntime ?? conversationPort().browser,
          clipboard: serverSupportsCapability(props.server, "browser-view-clipboard"),
        }
      : undefined,
  );
  const pluginsBlocked = createMemo((): MarketplaceAppsBlock | undefined => {
    const server = props.server;
    if (server?.kind !== "remote" || pluginServerId()) return undefined;
    if (!server.compatibility?.capabilities.length)
      return server.state === "connecting" || server.state === "online" ? { reason: "checking" } : undefined;
    const member = serverSupportsCapability(server, "mcp-servers-v1") && !serverRoleCanAdminister(server);
    return { reason: member ? "member" : "update", host: server.name };
  });
  const composerFree = createMemo(
    () =>
      manage() &&
      props.composerAvailable &&
      !controller.submitting() &&
      controller.voicePhase() === "idle" &&
      !controller.editingDeliveryId(),
  );
  const [pluginCatalogSettled, setPluginCatalogSettled] = createSignal(false);
  createEffect(
    () => props.open,
    (open) => {
      if (!open) return;
      setPluginCatalogSettled(false);
      void loadMarketplacePlugins((props.calls ?? desktopMarketplaceCalls()).pluginCatalog).then(() =>
        setPluginCatalogSettled(true),
      );
    },
  );
  const plugins = createMemo(() => marketplacePluginsForServer(props.server));
  const initialPluginSlug = createMemo(() => {
    const slug = props.pluginSlug ?? undefined;
    if (!slug || pluginCatalogSettled()) return slug;
    return marketplacePlugins().some((plugin) => plugin.slug === slug) ? slug : undefined;
  });
  const appendExample = (agentId: string, append: (target: { serverId: string; agentId: string }) => void) => {
    const server = props.server;
    if (!serverCanAdminister(server, "skills-admin-v1") || !props.agents.some((agent) => agent.id === agentId)) return;
    props.onOpenAgent(agentId);
    append({ serverId: server.id, agentId });
    props.onOpenChange(false);
  };

  return (
    <Show when={props.open}>
      <Loading>
        <MarketplaceModal
          open={true}
          calls={props.calls}
          macOS={props.macOS}
          macAppsUnavailable={
            props.server?.kind === "remote"
              ? serverSupportsCapability(props.server, MAC_APPS_LIMIT_CAPABILITY)
              : props.macOS === false
          }
          connectors={props.connectors}
          agents={manage() ? props.agents : []}
          activeAgentId={manage() ? props.activeAgentId : ""}
          hostServerId={remoteAdminServer(props.server, "skills-admin-v1")?.id}
          agentServerId={remoteAdminServer(props.server, "agent-install-v1")?.id}
          personaServerId={serverCanAdminister(props.server, AGENT_PERSONAS_CAPABILITY) ? props.server.id : undefined}
          agentUpdateServerId={remoteAdminServer(props.server, "agent-update-v1")?.id}
          xApp={manage() && serverCanAdminister(props.server, "agent-install-v1")}
          githubSkills={manage() && serverCanAdminister(props.server, "github-skills-v1")}
          onOpenChange={(open) => {
            if (!open) {
              props.onPluginSlugConsumed();
              props.onMarketplaceListingConsumed?.();
            }
            props.onOpenChange(open);
          }}
          onClose={() => {
            props.onPluginSlugConsumed();
            props.onMarketplaceListingConsumed?.();
            props.onClose();
          }}
          onTrySkill={
            composerFree()
              ? (agentId, skill) => appendExample(agentId, (target) => controller.appendSkillExample(target, skill))
              : undefined
          }
          onCreateSkill={
            composerFree()
              ? (agentId) => appendExample(agentId, (target) => controller.startSkillCreation(target))
              : undefined
          }
          onAgentInstalled={props.onAgentInstalled}
          onTeamInstalled={props.onTeamInstalled}
          plugins={plugins()}
          initialPluginSlug={initialPluginSlug()}
          initialPluginConnect={props.pluginConnect}
          onInitialPluginSlugConsumed={props.onPluginSlugConsumed}
          initialListing={props.marketplaceListing ?? undefined}
          onInitialListingConsumed={props.onMarketplaceListingConsumed}
          pluginServerId={pluginServerId()}
          pluginsBlocked={pluginsBlocked()}
          pluginSignInApp={serverSupportsCapability(props.server, "mcp-sign-in-app-v1")}
          mcpToolRuntimeNote={props.mcpToolRuntimeNote}
          mcpSignInRequest={props.mcpSignInRequest}
          onMcpSignInRequestHandled={props.onMcpSignInRequestHandled}
          onMcpSignIns={props.onMcpSignIns}
          pluginHostName={pluginHostName()}
          pluginSignInRelay={pluginSignInRelay()}
          pluginHostView={pluginHostView()}
          pluginAccounts={serverSupportsCapability(props.server, "mcp-accounts-v1")}
          pluginAccess={serverCanAdminister(props.server, "mcp-access-v1")}
          onRunPluginPrompt={
            composerFree()
              ? (agentId, prompt) =>
                  appendExample(agentId, (target) => controller.appendPluginPrompt(target, prompt.text))
              : undefined
          }
        />
      </Loading>
    </Show>
  );
}

export function SharedAgentInstallOverlay(props: {
  templateId: string | null | undefined;
  server: ServerSummary | undefined;
  calls?: AgentTemplateInstallCalls | undefined;
  onOpenLink: (url: string) => void;
  onClose: () => void;
  onInstalled: (agent: AddedAgent, serverId?: string) => Promise<void>;
}) {
  return (
    <Show when={props.templateId}>
      {(templateId) => (
        <Loading>
          <AgentTemplateInstall
            templateId={templateId()}
            server={remoteAdminServer(props.server, "agent-install-v1")}
            calls={props.calls}
            onOpenLink={props.onOpenLink}
            onClose={props.onClose}
            onInstalled={props.onInstalled}
          />
        </Loading>
      )}
    </Show>
  );
}

export function ServerSettingsOverlay(
  props: Omit<ServerSettingsModalProps, "storage" | "hostUpdate"> & {
    storage: Omit<ServerStorageOptions, "canManage">;
    hostUpdate: ServerUpdateOptions;
  },
) {
  const modal = omit(props, "storage", "hostUpdate");
  return (
    <Loading>
      <ServerSettingsModal
        {...modal}
        storage={
          serverHasStorage(props.server)
            ? {
                ...props.storage,
                canManage: canManageStorage(props.server),
                backgroundProcesses: serverHasBackgroundProcesses(props.server),
              }
            : undefined
        }
        hostUpdate={
          remoteUpdateServer(props.server)
            ? { ...props.hostUpdate, canManage: serverRoleCanAdminister(props.server) }
            : undefined
        }
      />
    </Loading>
  );
}

export function GlobalSearchOverlay(props: ComponentProps<typeof GlobalSearch>) {
  const search = omit(props, "open");
  return (
    <Show when={props.open}>
      <Loading>
        <GlobalSearch open={true} {...search} />
      </Loading>
    </Show>
  );
}

export function ChannelCreateOverlay(props: { distribution?: DistributionLauncherOptions | undefined }) {
  const channels = useChannels();
  const [waiting, setWaiting] = createSignal<{ serverId: string; run: DistributionRun }>();

  function connect(run?: DistributionRun) {
    const options = props.distribution;
    const server = distributionServer(options);
    if (!options || !server) return;
    if (run) setWaiting({ serverId: server.id, run });
    channels.closeEditor();
    options.connect();
  }

  createEffect(
    () => {
      const request = waiting();
      const options = props.distribution;
      const server = distributionServer(options);
      const signIns = options?.signIns();
      const app = server && postizApp(server);
      if (!request || !options || !app || server?.id !== request.serverId || signIns?.serverId !== request.serverId)
        return;
      const states = Object.values(signIns.states);
      if (!states.some((state) => state.signedIn && !state.needsSignIn)) return;
      return { request, app, states, calls: options.readConnections };
    },
    (check) => {
      if (!check) return;
      let current = true;
      const { request, calls, app, states } = check;
      void calls.listMcpServers(request.serverId).then(
        (configs) => {
          if (current && hasDistributionConnection(app, configs, states)) {
            setWaiting(undefined);
            void channels.command(distributionGrantCommand(request.run));
          }
        },
        () => {},
      );
      return () => {
        current = false;
      };
    },
  );

  return (
    <Show when={channels.state.editing === "create"}>
      <ChannelCreateDialog distribution={props.distribution} onConnectDistribution={connect} />
    </Show>
  );
}
