import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface VoicePort {
  voice: DaniDexDesktopApi["voice"];
}

export function voicePort(): VoicePort {
  return window.daniDex;
}
