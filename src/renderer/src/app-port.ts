import type { OpenBotDesktopApi } from "@openbot/contracts/ipc";
import type { CompanySignInCalls } from "./features/servers/ServerCompanySignInSection";

interface AppPort {
  getAppInfo: OpenBotDesktopApi["getAppInfo"];
  getAppAppearancePreference: OpenBotDesktopApi["getAppAppearancePreference"];
  getAppInterfaceSizePreference: OpenBotDesktopApi["getAppInterfaceSizePreference"];
  listRouterSkills: OpenBotDesktopApi["listRouterSkills"];
  previewSkillRoute: OpenBotDesktopApi["previewSkillRoute"];
  teachStart: OpenBotDesktopApi["teachStart"];
  teachAppendStep: OpenBotDesktopApi["teachAppendStep"];
  teachStop: OpenBotDesktopApi["teachStop"];
  teachGet: OpenBotDesktopApi["teachGet"];
  teachList: OpenBotDesktopApi["teachList"];
  teachDelete: OpenBotDesktopApi["teachDelete"];
  teachCaptureStart: OpenBotDesktopApi["teachCaptureStart"];
  teachCaptureStop: OpenBotDesktopApi["teachCaptureStop"];
  teachCaptureStatus: OpenBotDesktopApi["teachCaptureStatus"];
  teachDraftSkill: OpenBotDesktopApi["teachDraftSkill"];
  getLaunchCatalog: OpenBotDesktopApi["getLaunchCatalog"];
  installLaunchCatalog: OpenBotDesktopApi["installLaunchCatalog"];
  getAppLanguagePreference: OpenBotDesktopApi["getAppLanguagePreference"];
  getAppLogoColorPreference: OpenBotDesktopApi["getAppLogoColorPreference"];
  listInstalledFonts: OpenBotDesktopApi["listInstalledFonts"];
  onAppAppearancePreference: OpenBotDesktopApi["onAppAppearancePreference"];
  onAppInterfaceSizePreference: OpenBotDesktopApi["onAppInterfaceSizePreference"];
  onAppLanguagePreference: OpenBotDesktopApi["onAppLanguagePreference"];
  onAppLogoColorPreference: OpenBotDesktopApi["onAppLogoColorPreference"];
  openExternal: OpenBotDesktopApi["openExternal"];
  getSentMessageStats: OpenBotDesktopApi["getSentMessageStats"];
  reportRendererTiming: OpenBotDesktopApi["reportRendererTiming"];
  openUrl: OpenBotDesktopApi["openUrl"];
  openChatWindow: OpenBotDesktopApi["openChatWindow"];
  getChatWindows: OpenBotDesktopApi["getChatWindows"];
  onChatWindows: OpenBotDesktopApi["onChatWindows"];
  onQuitShortcutHint: OpenBotDesktopApi["onQuitShortcutHint"];
  setAppAppearancePreference: OpenBotDesktopApi["setAppAppearancePreference"];
  setAppInterfaceSizePreference: OpenBotDesktopApi["setAppInterfaceSizePreference"];
  setAppLanguagePreference: OpenBotDesktopApi["setAppLanguagePreference"];
  setAppLogoColorPreference: OpenBotDesktopApi["setAppLogoColorPreference"];
  agent: Pick<
    OpenBotDesktopApi["agent"],
    | "readConversationPage"
    | "searchConversationMessages"
    | "searchConversationFiles"
    | "listRoutines"
    | "listAgents"
    | "onScopedEvent"
  >;
  agentTemplates: Pick<OpenBotDesktopApi["agentTemplates"], "onOpenLink" | "takePendingLink">;
  acpRegistry: OpenBotDesktopApi["acpRegistry"];
  hostedSites: OpenBotDesktopApi["hostedSites"];
  billing: OpenBotDesktopApi["billing"];
  credits: OpenBotDesktopApi["credits"];
  referral: OpenBotDesktopApi["referral"];
  license: OpenBotDesktopApi["license"];
  auth: CompanySignInCalls &
    Pick<
      OpenBotDesktopApi["auth"],
      "listOwnerTransfers" | "acceptOwnerTransfer" | "declineOwnerTransfer" | "onOwnerTransfersChanged"
    >;
  hostedServers: OpenBotDesktopApi["hostedServers"];
  routineFeed: OpenBotDesktopApi["routineFeed"];
  events: OpenBotDesktopApi["events"];
  plugins: Pick<OpenBotDesktopApi["plugins"], "onOpenListing" | "takePendingListing">;
  marketplace: Pick<OpenBotDesktopApi["marketplace"], "onOpenListing" | "takePendingListing">;
  teamBlueprints: OpenBotDesktopApi["teamBlueprints"];
  servers: Pick<
    OpenBotDesktopApi["servers"],
    "onInvite" | "takePendingInvite" | "getOwnerTransfer" | "startOwnerTransfer" | "cancelOwnerTransfer"
  >;
}

export function appPort(): AppPort {
  return window.openbot;
}
