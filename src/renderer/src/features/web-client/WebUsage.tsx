import type { ServerSummary } from "@dani-dex/contracts/ipc";
import { UsageLimits, type UsageLimitsProps } from "@dani-dex/ui/features/usage/UsageLimits";
import { Show } from "solid-js";
import { AgentUsagePanel } from "../../lazy-views";
import type { UsagePort } from "../usage/usage-port";

interface WebUsageProps extends UsageLimitsProps {
  server: ServerSummary | undefined;
  port: UsagePort;
}

export function WebUsage(props: WebUsageProps) {
  return (
    <Show when={props.server}>
      {(server) => (
        <AgentUsagePanel
          port={props.port}
          serverId={server().id}
          hostName={server().name}
          limits={<UsageLimits {...props} />}
        />
      )}
    </Show>
  );
}
