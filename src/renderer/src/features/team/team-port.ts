import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface TeamPort {
  servers: Pick<DaniDexDesktopApi["servers"], "onPresence" | "setTyping">;
}

export function teamPort(): TeamPort {
  return window.daniDex;
}
