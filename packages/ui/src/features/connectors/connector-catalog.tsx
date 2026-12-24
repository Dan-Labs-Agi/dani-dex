import type { SkillCategory } from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import { ComposioLogo } from "./ComposioLogo";
import type { ConnectorId } from "./connectors";

export interface ConnectorListing {
  title: AppTextKey;
  tagline: AppTextKey;
  category: SkillCategory;
  composioSlug: string | null;
}

export const CONNECTOR_LISTINGS: Readonly<Record<ConnectorId, ConnectorListing>> = {
  slack: {
    title: "connector.slack.title",
    tagline: "marketplace.app.slackTagline",
    category: "productivity",
    composioSlug: "slack",
  },
  discord: {
    title: "connector.discord.title",
    tagline: "marketplace.app.discordTagline",
    category: "productivity",
    composioSlug: "discord",
  },
  telegram: {
    title: "connector.telegram.title",
    tagline: "marketplace.app.telegramTagline",
    category: "productivity",
    composioSlug: "telegram",
  },
  whatsapp: {
    title: "connector.whatsapp.title",
    tagline: "marketplace.app.whatsappTagline",
    category: "productivity",
    composioSlug: "whatsapp",
  },
  github: {
    title: "connector.github.title",
    tagline: "marketplace.app.githubTagline",
    category: "coding",
    composioSlug: "github",
  },
  onepassword: {
    title: "connector.onePassword.title",
    tagline: "marketplace.app.onePasswordTagline",
    category: "productivity",
    composioSlug: "1password",
  },
  bitwarden: {
    title: "connector.bitwarden.title",
    tagline: "marketplace.app.bitwardenTagline",
    category: "productivity",
    composioSlug: "bitwarden",
  },
  protonpass: {
    title: "connector.protonPass.title",
    tagline: "marketplace.app.protonPassTagline",
    category: "productivity",
    composioSlug: null,
  },
};

export function ConnectorLogo(props: { id: ConnectorId; class?: string | undefined }) {
  return <ComposioLogo slug={CONNECTOR_LISTINGS[props.id].composioSlug} class={props.class} />;
}
