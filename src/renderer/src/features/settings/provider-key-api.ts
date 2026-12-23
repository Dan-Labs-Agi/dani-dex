import type { ProviderAdminDesktopApi } from "@dani-dex/contracts/ipc";
import type { ProviderKeyApi } from "@dani-dex/ui/features/settings/OpenCodeKeyDialog";

export const providerKeyApi: ProviderKeyApi = {
  getProviderApiKeyState: (provider) => window.daniDex.getProviderApiKeyState(provider),
  setProviderApiKey: (input) => window.daniDex.setProviderApiKey(input),
  clearProviderApiKey: (provider) => window.daniDex.clearProviderApiKey(provider),
  openExternal: (destination) => window.daniDex.openExternal(destination),
};

export function hostProviderKeyApi(
  admin: () => ProviderAdminDesktopApi,
  serverId: string,
  openExternal: ProviderKeyApi["openExternal"] = (destination) => window.daniDex.openExternal(destination),
): ProviderKeyApi {
  return {
    onHost: true,
    getProviderApiKeyState: (provider) => admin().getApiKeyState(provider, serverId),
    setProviderApiKey: (input) => admin().setApiKey(input, serverId),
    clearProviderApiKey: (provider) => admin().clearApiKey(provider, serverId),
    openExternal,
  };
}
