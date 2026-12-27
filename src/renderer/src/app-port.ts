import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";
import type { CompanySignInCalls } from "./features/servers/ServerCompanySignInSection";

interface AppPort {
  getAppInfo: DaniDexDesktopApi["getAppInfo"];
  getAppAppearancePreference: DaniDexDesktopApi["getAppAppearancePreference"];
  getAppInterfaceSizePreference: DaniDexDesktopApi["getAppInterfaceSizePreference"];
  listRouterSkills: DaniDexDesktopApi["listRouterSkills"];
  previewSkillRoute: DaniDexDesktopApi["previewSkillRoute"];
  teachStart: DaniDexDesktopApi["teachStart"];
  teachAppendStep: DaniDexDesktopApi["teachAppendStep"];
  teachStop: DaniDexDesktopApi["teachStop"];
  teachGet: DaniDexDesktopApi["teachGet"];
  teachList: DaniDexDesktopApi["teachList"];
  teachDelete: DaniDexDesktopApi["teachDelete"];
  teachCaptureStart: DaniDexDesktopApi["teachCaptureStart"];
  teachCaptureStop: DaniDexDesktopApi["teachCaptureStop"];
  teachCaptureStatus: DaniDexDesktopApi["teachCaptureStatus"];
  teachDraftSkill: DaniDexDesktopApi["teachDraftSkill"];
  getLaunchCatalog: DaniDexDesktopApi["getLaunchCatalog"];
  installLaunchCatalog: DaniDexDesktopApi["installLaunchCatalog"];
  getAppLanguagePreference: DaniDexDesktopApi["getAppLanguagePreference"];
  getAppLogoColorPreference: DaniDexDesktopApi["getAppLogoColorPreference"];
  listInstalledFonts: DaniDexDesktopApi["listInstalledFonts"];
  onAppAppearancePreference: DaniDexDesktopApi["onAppAppearancePreference"];
  onAppInterfaceSizePreference: DaniDexDesktopApi["onAppInterfaceSizePreference"];
  onAppLanguagePreference: DaniDexDesktopApi["onAppLanguagePreference"];
  onKeychainFallbackNotice: DaniDexDesktopApi["onKeychainFallbackNotice"];
  onAppLogoColorPreference: DaniDexDesktopApi["onAppLogoColorPreference"];
  openExternal: DaniDexDesktopApi["openExternal"];
  getSentMessageStats: DaniDexDesktopApi["getSentMessageStats"];
  reportRendererTiming: DaniDexDesktopApi["reportRendererTiming"];
  openUrl: DaniDexDesktopApi["openUrl"];
  openChatWindow: DaniDexDesktopApi["openChatWindow"];
  getChatWindows: DaniDexDesktopApi["getChatWindows"];
  onChatWindows: DaniDexDesktopApi["onChatWindows"];
  onQuitShortcutHint: DaniDexDesktopApi["onQuitShortcutHint"];
  setAppAppearancePreference: DaniDexDesktopApi["setAppAppearancePreference"];
  setAppInterfaceSizePreference: DaniDexDesktopApi["setAppInterfaceSizePreference"];
  setAppLanguagePreference: DaniDexDesktopApi["setAppLanguagePreference"];
  setAppLogoColorPreference: DaniDexDesktopApi["setAppLogoColorPreference"];
  agent: Pick<
    DaniDexDesktopApi["agent"],
    | "readConversationPage"
    | "searchConversationMessages"
    | "searchConversationFiles"
    | "listRoutines"
    | "listAgents"
    | "onScopedEvent"
  >;
  agentTemplates: Pick<DaniDexDesktopApi["agentTemplates"], "onOpenLink" | "takePendingLink">;
  acpRegistry: DaniDexDesktopApi["acpRegistry"];
  hostedSites: DaniDexDesktopApi["hostedSites"];
  billing: DaniDexDesktopApi["billing"];
  credits: DaniDexDesktopApi["credits"];
  referral: DaniDexDesktopApi["referral"];
  license: DaniDexDesktopApi["license"];
  auth: CompanySignInCalls &
    Pick<
      DaniDexDesktopApi["auth"],
      "listOwnerTransfers" | "acceptOwnerTransfer" | "declineOwnerTransfer" | "onOwnerTransfersChanged"
    >;
  hostedServers: DaniDexDesktopApi["hostedServers"];
  routineFeed: DaniDexDesktopApi["routineFeed"];
  events: DaniDexDesktopApi["events"];
  plugins: Pick<DaniDexDesktopApi["plugins"], "onOpenListing" | "takePendingListing">;
  marketplace: Pick<DaniDexDesktopApi["marketplace"], "onOpenListing" | "takePendingListing">;
  teamBlueprints: DaniDexDesktopApi["teamBlueprints"];
  servers: Pick<
    DaniDexDesktopApi["servers"],
    "onInvite" | "takePendingInvite" | "getOwnerTransfer" | "startOwnerTransfer" | "cancelOwnerTransfer"
  >;
}

export function appPort(): AppPort {
  return window.daniDex;
}
