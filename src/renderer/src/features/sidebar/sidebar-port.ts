import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface SidebarPort {
  agent: Pick<
    DaniDexDesktopApi["agent"],
    "getSidebarLayout" | "mutateSidebarLayout" | "getSidebarPins" | "setSidebarPins" | "seedSidebarPins"
  >;
  storage: Pick<DaniDexDesktopApi["storage"], "getDisk" | "getMachineMetrics">;
  hostAdmin: Pick<DaniDexDesktopApi["hostAdmin"], "getMachineAlerts">;
}

export type SidebarCardsPort = Pick<SidebarPort, "storage" | "hostAdmin">;

export function sidebarPort(): SidebarPort {
  return window.daniDex;
}
