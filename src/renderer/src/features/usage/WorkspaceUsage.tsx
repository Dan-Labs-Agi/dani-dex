import { useText } from "@dani-dex/ui/text";
import { createMemo, Loading } from "solid-js";
import { AgentUsagePanel } from "../../lazy-views";
import { useServers } from "../servers/servers-context";
import { useWindowPage } from "../window/window-page-context";
import { UsageMachine } from "./UsageMachine";
import { WorkspaceUsageLimits } from "./WorkspaceUsageLimits";

export function WorkspaceUsage() {
  const { settingsView } = useWindowPage();
  const { t } = useText();
  const { activeServer, activeServerId } = useServers();
  const agentId = createMemo(() => {
    const asked = settingsView().usageOf;
    return asked?.serverId === activeServerId() ? asked.agentId : undefined;
  });
  return (
    <Loading>
      <AgentUsagePanel
        serverId={activeServerId()}
        hostName={activeServer()?.name ?? t("app.page.serverFallback")}
        agentId={agentId()}
        machine={<UsageMachine serverId={activeServerId()} />}
        limits={<WorkspaceUsageLimits serverId={activeServerId()} />}
      />
    </Loading>
  );
}
