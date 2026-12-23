import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface SettingsPort {
  getAgentDefaults: DaniDexDesktopApi["getAgentDefaults"];
  getAgentMemoryLimitPreference: DaniDexDesktopApi["getAgentMemoryLimitPreference"];
  getAnalyticsPreference: DaniDexDesktopApi["getAnalyticsPreference"];
  getAppBehaviorPreference: DaniDexDesktopApi["getAppBehaviorPreference"];
  getApprovalAutomation: DaniDexDesktopApi["getApprovalAutomation"];
  getBusyMessageModePreference: DaniDexDesktopApi["getBusyMessageModePreference"];
  getExternalLinkPreference: DaniDexDesktopApi["getExternalLinkPreference"];
  listExternalLinkBrowsers: DaniDexDesktopApi["listExternalLinkBrowsers"];
  chooseExternalLinkApp: DaniDexDesktopApi["chooseExternalLinkApp"];
  onExternalLinkFallback: DaniDexDesktopApi["onExternalLinkFallback"];
  getRemoteNetworkRoute: DaniDexDesktopApi["getRemoteNetworkRoute"];
  getRemoteSessionReusePreference: DaniDexDesktopApi["getRemoteSessionReusePreference"];
  onAgentMemoryLimitPreference: DaniDexDesktopApi["onAgentMemoryLimitPreference"];
  onAnalyticsPreference: DaniDexDesktopApi["onAnalyticsPreference"];
  onApprovalAutomation: DaniDexDesktopApi["onApprovalAutomation"];
  onOpenSettings: DaniDexDesktopApi["onOpenSettings"];
  onOpenUpdateSettings: DaniDexDesktopApi["onOpenUpdateSettings"];
  setAnalyticsPreference: DaniDexDesktopApi["setAnalyticsPreference"];
  setAppBehaviorPreference: DaniDexDesktopApi["setAppBehaviorPreference"];
  setExternalLinkPreference: DaniDexDesktopApi["setExternalLinkPreference"];
  setRemoteNetworkRoute: DaniDexDesktopApi["setRemoteNetworkRoute"];
  setRemoteSessionReusePreference: DaniDexDesktopApi["setRemoteSessionReusePreference"];
  agent: Pick<
    DaniDexDesktopApi["agent"],
    | "listAgents"
    | "updateAgent"
    | "listAgentNotificationLevels"
    | "setAgentNotificationLevel"
    | "onScopedEvent"
    | "onSyncChanged"
  >;
  dynamicIsland: Pick<
    DaniDexDesktopApi["dynamicIsland"],
    "getBuiltInDisplayGeometry" | "getPreference" | "onPreference" | "setPreference" | "setXWayland"
  >;
  notifications: Pick<DaniDexDesktopApi["notifications"], "getPreference" | "openSettings" | "setPreference" | "test">;
  update: Pick<DaniDexDesktopApi["update"], "getPreference" | "onPreference" | "setPreference">;
}

export function settingsPort(): SettingsPort {
  return window.daniDex;
}
