import type { OpenBotDesktopApi } from "@openbot/contracts/ipc";

interface TeamPort {
  servers: Pick<OpenBotDesktopApi["servers"], "onPresence" | "setTyping">;
}

export function teamPort(): TeamPort {
  return window.openbot;
}
