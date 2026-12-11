import type { McpServerConfig, McpSignInState } from "@openbot/contracts/ipc";
import { isPluginAppConfig, type MarketplacePluginApp } from "@openbot/ui/features/settings/marketplace-plugins";

export function hasDistributionConnection(
  app: MarketplacePluginApp,
  configs: readonly McpServerConfig[],
  signIns: readonly McpSignInState[],
): boolean {
  return configs.some((config) => {
    if (!config.enabled || !isPluginAppConfig(config, app)) return false;
    const signIn = signIns.find((entry) => entry.mcpServerId === config.id);
    return signIn?.needsSignIn !== true && (signIn?.signedIn === true || config.headers.length > 0);
  });
}
