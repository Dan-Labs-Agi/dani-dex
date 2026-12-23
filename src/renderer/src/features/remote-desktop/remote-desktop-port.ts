import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface RemoteDesktopPort {
  remoteDesktop: Pick<
    DaniDexDesktopApi["remoteDesktop"],
    "connect" | "disconnect" | "list" | "onEvent" | "selectDisplay"
  >;
}

export function remoteDesktopPort(): RemoteDesktopPort {
  return window.daniDex;
}
