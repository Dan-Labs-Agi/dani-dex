import { RailMoveCreditsDialog } from "@dani-dex/ui/features/credits/MoveCreditsDialog";
import { UsageLimits } from "@dani-dex/ui/features/usage/UsageLimits";
import { createSignal, Show } from "solid-js";
import { appPort } from "../../app-port";
import { createCreditsCard } from "../credits/credits-card";
import { useCustomAgents } from "../custom-agents/custom-agents-context";
import { useServers } from "../servers/servers-context";
import { useSettings } from "../settings/settings-context";
import { useWindowPage } from "../window/window-page-context";
import { createWorkflowMediaCredits } from "../workflows/workflow-media-credits";
import { desktopMediaCredits } from "../workflows/workflows-port";
import { usePlanLimitRows } from "./plan-limit-rows";

export function WorkspaceUsageLimits(props: { serverId: string }) {
  const windowPage = useWindowPage();
  const { activeServer } = useServers();
  const { setSkillsMarketplaceOpen, setPendingPluginSlug, setPendingPluginConnect } = useSettings();
  const { customAgentUsage } = useCustomAgents();
  const usageRows = usePlanLimitRows();
  const mediaCredits = createWorkflowMediaCredits(() => props.serverId, desktopMediaCredits);
  const [movingCredits, setMovingCredits] = createSignal(false);
  const credits = createCreditsCard({
    state: () => windowPage.creditsMenu().state,
    available: windowPage.creditsAvailable,
    server: activeServer,
    localServerId: () => windowPage.creditsMenu().localServerId,
    calls: window.daniDex.hostAdmin,
    asks: {
      readMuted: (serverId) => window.daniDex.agent.readCreditsAskMuted(serverId),
      setMuted: (muted, serverId) => window.daniDex.agent.setCreditsAskMuted({ muted }, serverId),
    },
    onBuy: windowPage.openCredits,
    onMove: () => setMovingCredits(true),
    openUrl: (url) => appPort().openUrl(url),
  });
  return (
    <>
      <UsageLimits
        {...credits.card}
        usageRows={usageRows()}
        customAgentUsage={activeServer()?.kind === "local" ? customAgentUsage() : []}
        mediaCredits={mediaCredits()}
        onMediaCredits={(provider) => {
          setPendingPluginConnect(false);
          setPendingPluginSlug(provider);
          setSkillsMarketplaceOpen(true);
        }}
      />
      <Show when={movingCredits() ? credits.wallet()?.movable : null}>
        {(wallet) => (
          <RailMoveCreditsDialog
            calls={() => appPort().credits}
            server={wallet()}
            onChange={windowPage.adoptCredits}
            onClose={() => setMovingCredits(false)}
          />
        )}
      </Show>
    </>
  );
}
