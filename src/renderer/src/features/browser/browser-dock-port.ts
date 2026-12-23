import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface BrowserDockPort {
  agent: Pick<DaniDexDesktopApi["agent"], "respondToBrowserSecret">;
  browserDock: Pick<
    DaniDexDesktopApi["browserDock"],
    "getPresentation" | "onPresentation" | "performAction" | "setFrame"
  >;
}

export function browserDockPort(): BrowserDockPort {
  return window.daniDex;
}
