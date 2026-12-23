import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface OnboardingPort {
  getSetupState: DaniDexDesktopApi["getSetupState"];
  saveSetup: DaniDexDesktopApi["saveSetup"];
  onSetupState: DaniDexDesktopApi["onSetupState"];
  servers: Pick<DaniDexDesktopApi["servers"], "previewInvite">;
  openUrl: DaniDexDesktopApi["openUrl"];
  getAnalyticsDefault: DaniDexDesktopApi["getAnalyticsDefault"];
}

export function onboardingPort(): OnboardingPort {
  return window.daniDex;
}
