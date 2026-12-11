import type { ClientAgentSummary, CreateAgentInput, ServerSummary } from "@openbot/contracts/ipc";
import { CHANNEL_BROWSER_CAPABILITY } from "@openbot/contracts/team-protocol/channel-browser-v1";
import { Alert, AlertDescription, Button, Dialog } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { createStore, onCleanup, onSettled, Show } from "solid-js";
import { serverCanManageMcp, serverSupportsCapability } from "../servers/server-capabilities";
import type { MarketplaceCalls } from "../settings/marketplace-calls";
import { marketplacePluginsForServer } from "../settings/marketplace-plugin-source";
import { useChannels } from "./channels-context";
import { hasDistributionConnection } from "./distribution-connection";
import { createDistributionLaunch } from "./distribution-launch";

export interface DistributionLauncherOptions {
  server(): ServerSummary | undefined;
  readConnections: Pick<MarketplaceCalls["mcp"], "listMcpServers" | "listMcpSignIns">;
  createAgent(input: CreateAgentInput, serverId: string): Promise<ClientAgentSummary>;
  connect(): void;
}

interface DistributionState {
  connection: "checking" | "connected" | "disconnected" | "failed";
  starting: boolean;
  error: string;
}

function postizApp(server: ServerSummary) {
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
  const launch = createDistributionLaunch(t("channel.distribution.title"));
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
    if (state.starting || state.connection !== "connected") return;
    props.onBusy(true);
    setState((state) => {
      state.starting = true;
      state.error = "";
    });
    try {
      if (!(await checkConnection())) return;
      const port = channels.port();
      const channelId = await launch(
        {
          createAgent: (input) => props.options.createAgent(input, props.serverId),
          command: (input) => port.agent.channelCommand(input),
        },
        lifetime.signal,
      );
      if (!lifetime.signal.aborted) await channels.open(channelId);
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
        <Show
          when={state.connection === "connected" || state.starting}
          fallback={
            <>
              <Button variant="ghost" disabled={state.connection === "checking"} onClick={() => void checkConnection()}>
                {t("channel.distribution.check")}
              </Button>
              <Button onClick={props.options.connect}>{t("channel.distribution.connect")}</Button>
            </>
          }
        >
          <Button disabled={state.starting} onClick={() => void start()}>
            {state.starting ? t("channel.distribution.starting") : t("channel.distribution.start")}
          </Button>
        </Show>
      </div>
    </div>
  );
}
