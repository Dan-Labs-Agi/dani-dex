import type { ClientAgentSummary, CreateAgentInput, McpSignInState, ServerSummary } from "@dani-dex/contracts/ipc";
import { CHANNEL_BROWSER_CAPABILITY } from "@dani-dex/contracts/team-protocol/channel-browser-v1";
import { Alert, AlertDescription, Button, Dialog } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createStore, onCleanup, onSettled, Show } from "solid-js";
import { serverCanManageMcp, serverSupportsCapability } from "../servers/server-capabilities";
import type { MarketplaceCalls } from "../settings/marketplace-calls";
import { marketplacePluginsForServer } from "../settings/marketplace-plugin-source";
import { useChannels } from "./channels-context";
import { hasDistributionConnection } from "./distribution-connection";
import { createDistributionLaunch, type DistributionRun } from "./distribution-launch";

export interface DistributionLauncherOptions {
  server(): ServerSummary | undefined;
  readConnections: Pick<MarketplaceCalls["mcp"], "listMcpServers" | "listMcpSignIns">;
  signIns(): { serverId: string; states: Readonly<Record<string, McpSignInState>> } | null;
  createAgent(input: CreateAgentInput, serverId: string): Promise<ClientAgentSummary>;
  connect(): void;
}

interface DistributionState {
  connection: "checking" | "connected" | "disconnected" | "failed";
  starting: boolean;
  error: string;
}

export function postizApp(server: ServerSummary) {
  return marketplacePluginsForServer(server).find((plugin) => plugin.slug === "postiz")?.apps[0];
}

export function distributionServer(options: DistributionLauncherOptions | undefined) {
  const server = options?.server();
  return serverCanManageMcp(server) && serverSupportsCapability(server, CHANNEL_BROWSER_CAPABILITY) && postizApp(server)
    ? server
    : undefined;
}

export function DistributionLauncher(props: {
  options: DistributionLauncherOptions;
  serverId: string;
  onBack(): void;
  onBusy(busy: boolean): void;
  onConnect(run?: DistributionRun): void;
}) {
  const channels = useChannels();
  const { t, errorMessage } = useText();
  const lifetime = new AbortController();
  onCleanup(() => {
    lifetime.abort();
    props.onBusy(false);
  });
  const [state, setState] = createStore<DistributionState>({
    connection: "checking",
    starting: false,
    error: "",
  });
  const launch = createDistributionLaunch(t("channel.distribution.title"), t("channel.distribution.kickoff"));
  async function checkConnection() {
    setState((state) => {
      state.connection = "checking";
    });
    const server = distributionServer(props.options);
    const app = server && postizApp(server);
    try {
      if (!server || !app || server.id !== props.serverId) return false;
      const [configs, signIns] = await Promise.all([
        props.options.readConnections.listMcpServers(props.serverId),
        props.options.readConnections.listMcpSignIns(props.serverId),
      ]);
      if (lifetime.signal.aborted) return false;
      const connected = hasDistributionConnection(app, configs, signIns);
      setState((state) => {
        state.connection = connected ? "connected" : "disconnected";
      });
      return connected;
    } catch {
      if (!lifetime.signal.aborted)
        setState((state) => {
          state.connection = "failed";
        });
      return false;
    }
  }
  onSettled(() => {
    void checkConnection();
  });

  async function start() {
    if (state.starting) return;
    props.onBusy(true);
    setState((state) => {
      state.starting = true;
      state.error = "";
    });
    try {
      const port = channels.port();
      const run = await launch(
        {
          createAgent: (input) => props.options.createAgent(input, props.serverId),
          command: (input) => port.agent.channelCommand(input),
        },
        lifetime.signal,
      );
      if (lifetime.signal.aborted) return;
      const connected = state.connection === "connected";
      const openConnection = props.onConnect;
      await channels.open(run.channelId);
      if (!connected) openConnection(run);
    } catch (error) {
      if (!lifetime.signal.aborted)
        setState((state) => {
          state.error = errorMessage(error, t("channel.distribution.launchFailed"));
        });
    } finally {
      if (!lifetime.signal.aborted) {
        setState((state) => {
          state.starting = false;
        });
        props.onBusy(false);
      }
    }
  }

  return (
    <div class="channel-create-form channel-distribution">
      <Dialog.Description as="p">{t("channel.distribution.description")}</Dialog.Description>
      <Button variant="ghost" onClick={() => void channels.port().openUrl("https://app.postiz.com/")}>
        {t("channel.distribution.accounts")}
      </Button>
      <Show when={state.connection === "disconnected"}>
        <p>{t("channel.distribution.notConnected")}</p>
      </Show>
      <Show when={state.connection === "connected"}>
        <p>{t("channel.distribution.connected")}</p>
      </Show>
      <Show when={state.connection === "failed" || state.error}>
        <Alert tone="danger" role="alert">
          <AlertDescription>{state.error || t("channel.distribution.connectionFailed")}</AlertDescription>
        </Alert>
      </Show>
      <div class="channel-editor-footer">
        <Button variant="ghost" disabled={state.starting} onClick={props.onBack}>
          {t("common.back")}
        </Button>
        <Show when={state.connection !== "connected"}>
          <Button variant="ghost" disabled={state.starting} onClick={() => props.onConnect()}>
            {t("channel.distribution.connect")}
          </Button>
        </Show>
        <Button disabled={state.starting} onClick={() => void start()}>
          {state.starting ? t("channel.distribution.starting") : t("channel.distribution.start")}
        </Button>
      </div>
    </div>
  );
}
