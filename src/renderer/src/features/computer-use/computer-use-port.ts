import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface ComputerUsePort {
  computerUse: DaniDexDesktopApi["computerUse"];
  remoteDesktop: Pick<DaniDexDesktopApi["remoteDesktop"], "checkSetup">;
  update: Pick<DaniDexDesktopApi["update"], "getStatus" | "restartWhenIdle">;
}

export function computerUsePort(): ComputerUsePort {
  return window.daniDex;
}
