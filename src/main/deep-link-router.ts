import { parseAgentTemplateUrl } from "@dani-dex/contracts/agent-template-links";
import { parseDaniAccountAuthDeepLink } from "@dani-dex/contracts/dani-account";
import { type InviteLinkOptions, parseInviteUrl } from "@dani-dex/contracts/invite-links";
import { type MarketplaceListingLink, parseMarketplaceUrl } from "@dani-dex/contracts/marketplace-links";
import { parsePluginUrl } from "@dani-dex/contracts/plugin-links";

export type DeepLink =
  | { kind: "account-auth"; token: string }
  | { kind: "invite"; url: string }
  | { kind: "plugin"; slug: string }
  | { kind: "agent-template"; id: string }
  | { kind: "marketplace"; link: MarketplaceListingLink }
  | { kind: "mcp-auth"; state: string; code: string }
  | { kind: "slack-workspace"; nonce: string; grant: string }
  | { kind: "discord-guild"; nonce: string; grant: string }
  | { kind: "near-signature"; nonce: string; data: string };

export type RendererDeepLink = Exclude<
  DeepLink,
  { kind: "account-auth" | "mcp-auth" | "slack-workspace" | "discord-guild" | "near-signature" }
>;

export const MCP_OAUTH_REDIRECT_URL = "openbot://mcp-auth";

const MCP_OAUTH_HOST = "mcp-auth";
const SLACK_WORKSPACE_HOST = "slack-workspace";
const NEAR_SIGNATURE_HOST = "near-signature";
const DISCORD_GUILD_HOST = "discord-guild";

export function parseDeepLink(value: string, options: InviteLinkOptions = {}): DeepLink | null {
  const accountAuthToken = parseDaniAccountAuthDeepLink(value);
  if (accountAuthToken) return { kind: "account-auth", token: accountAuthToken };

  try {
    parseInviteUrl(value, options);
    return { kind: "invite", url: value };
  } catch {}

  try {
    return { kind: "plugin", slug: parsePluginUrl(value) };
  } catch {}

  try {
    return { kind: "agent-template", id: parseAgentTemplateUrl(value) };
  } catch {}

  try {
    return { kind: "marketplace", link: parseMarketplaceUrl(value) };
  } catch {}

  return parseMcpAuthUrl(value) ?? parseSlackUrl(value);
}

function parseSlackUrl(value: string): DeepLink | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "openbot:") return null;
  if (url.hostname === SLACK_WORKSPACE_HOST) {
    const nonce = url.searchParams.get("nonce");
    const grant = url.searchParams.get("grant");
    return nonce && grant ? { kind: "slack-workspace", nonce, grant } : null;
  }
  if (url.hostname === DISCORD_GUILD_HOST) {
    const nonce = url.searchParams.get("nonce");
    const grant = url.searchParams.get("grant");
    return nonce && grant ? { kind: "discord-guild", nonce, grant } : null;
  }
  if (url.hostname === NEAR_SIGNATURE_HOST) {
    const nonce = url.searchParams.get("nonce");
    const data = url.searchParams.get("data");
    return nonce && data ? { kind: "near-signature", nonce, data } : null;
  }
  return null;
}

function parseMcpAuthUrl(value: string): DeepLink | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "openbot:" || url.hostname !== MCP_OAUTH_HOST) return null;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return null;
  return { kind: "mcp-auth", state, code };
}

export function findDeepLink(values: string[], options: InviteLinkOptions = {}): DeepLink | null {
  for (const value of values) {
    const link = parseDeepLink(value, options);
    if (link) return link;
  }
  return null;
}

export function isDeepLinkKind<Kind extends RendererDeepLink["kind"]>(
  link: RendererDeepLink,
  kind: Kind,
): link is Extract<RendererDeepLink, { kind: Kind }> {
  return link.kind === kind;
}

export function takeRendererDeepLink(link: DeepLink | null): RendererDeepLink | null {
  return link &&
    link.kind !== "account-auth" &&
    link.kind !== "mcp-auth" &&
    link.kind !== "slack-workspace" &&
    link.kind !== "discord-guild" &&
    link.kind !== "near-signature"
    ? link
    : null;
}
