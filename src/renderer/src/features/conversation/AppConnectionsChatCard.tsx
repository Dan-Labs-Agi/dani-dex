import { composioLogoUrl } from "@dani-dex/contracts/composio-apps";
import { LOCAL_SERVER_ID } from "@dani-dex/contracts/ipc";
import type { AgentMessage } from "@dani-dex/ui/data";
import { AppConnectionsCard } from "@dani-dex/ui/features/conversation/AppConnectionsCard";
import { darkLogos } from "@dani-dex/ui/features/marketplace/marketplace-view";
import { useText } from "@dani-dex/ui/text";
import { onSettled } from "solid-js";
import { appConnectionsCard, connectApps, openSignInAgain, readAppConnections, skipApp } from "./app-connections-flow";
import { useConversationViewScope } from "./conversation-scope";

interface AppConnectionsChatCardProps {
  messageId: string;
  slugs: readonly string[];
  onContinue: () => (body: string) => boolean | Promise<boolean>;
}

export function AppConnectionsChatCard(props: AppConnectionsChatCardProps) {
  const { t } = useText();
  const { props: view } = useConversationViewScope();
  const available = () => view.server?.id === LOCAL_SERVER_ID;
  const card = () => appConnectionsCard(props.messageId);
  const nameOf = (slug: string) => card()?.names[slug] ?? slug;
  const read = (force: boolean) => void readAppConnections(props.messageId, props.slugs, force);
  onSettled(() => {
    if (!available()) return;
    read(false);
    const refresh = () => read(false);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  });
  return (
    <AppConnectionsCard
      rows={props.slugs.map((slug) => ({
        slug,
        name: nameOf(slug),
        iconUrl: composioLogoUrl(slug, darkLogos()),
        state: available() ? (card()?.states[slug] ?? "checking") : "idle",
      }))}
      signedIn={card()?.signedIn ?? true}
      stale={card()?.stale ?? false}
      available={available()}
      onConnect={(slugs) => {
        const send = props.onContinue();
        connectApps(props.messageId, slugs, (done) =>
          send(t("chat.appConnections.message", { names: done.map(nameOf).join(", ") })),
        );
      }}
      onOpenAgain={openSignInAgain}
      onSkip={(slug) => skipApp(props.messageId, slug)}
      onSignIn={
        view.onOpenMarketplaceApp ? () => view.onOpenMarketplaceApp?.({ appId: "composio", connect: true }) : undefined
      }
      onRefresh={() => read(true)}
    />
  );
}

export function useThreadAppConnectionsCard(onContinue: () => (body: string) => boolean | Promise<boolean>) {
  return (message: AgentMessage) => {
    const marker = message.actionMarker;
    if (marker?.kind !== "app-connections") return undefined;
    return <AppConnectionsChatCard messageId={message.id} slugs={marker.slugs} onContinue={onContinue} />;
  };
}
