import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface AgentDockPort {
  agentDock: DaniDexDesktopApi["agentDock"];
  agent: Pick<DaniDexDesktopApi["agent"], "respondToBrowserSecret">;
}

export function agentDockPort(): AgentDockPort {
  return window.daniDex;
}
