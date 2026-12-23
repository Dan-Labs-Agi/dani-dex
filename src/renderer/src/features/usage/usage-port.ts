import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

export interface UsagePort {
  agent: Pick<DaniDexDesktopApi["agent"], "getHostAnalytics" | "listAgents" | "onScopedEvent">;
  servers: Pick<DaniDexDesktopApi["servers"], "onEvent">;
}

export function usagePort(): UsagePort {
  return window.daniDex;
}
