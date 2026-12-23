import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";

interface ProvidersPort {
  cancelProviderCodeLogin: DaniDexDesktopApi["cancelProviderCodeLogin"];
  connectProvider: DaniDexDesktopApi["connectProvider"];
  connectProviderInMainlandChina: DaniDexDesktopApi["connectProviderInMainlandChina"];
  cancelProviderSignIn: DaniDexDesktopApi["cancelProviderSignIn"];
  refreshAgentProviders: DaniDexDesktopApi["refreshAgentProviders"];
  setProviderOn: DaniDexDesktopApi["setProviderOn"];
  restartProvider: DaniDexDesktopApi["restartProvider"];
  cancelProviderRestart: DaniDexDesktopApi["cancelProviderRestart"];
  chooseInstalledCli: DaniDexDesktopApi["chooseInstalledCli"];
  startProviderCodeLogin: DaniDexDesktopApi["startProviderCodeLogin"];
  providerRuntimes: DaniDexDesktopApi["providerRuntimes"];
  connectProviderAccount: DaniDexDesktopApi["connectProviderAccount"];
  connectProviderAccountKey: DaniDexDesktopApi["connectProviderAccountKey"];
  cancelProviderAccountSignIn: DaniDexDesktopApi["cancelProviderAccountSignIn"];
  renameProviderAccount: DaniDexDesktopApi["renameProviderAccount"];
  removeProviderAccount: DaniDexDesktopApi["removeProviderAccount"];
  setProviderAccountPool: DaniDexDesktopApi["setProviderAccountPool"];
  setLiveVoiceAccount: DaniDexDesktopApi["setLiveVoiceAccount"];
  signOutProvider: DaniDexDesktopApi["signOutProvider"];
  providerUsageResets: DaniDexDesktopApi["providerUsageResets"];
  resetProviderUsage: DaniDexDesktopApi["resetProviderUsage"];
  providerAdmin: DaniDexDesktopApi["providerAdmin"];
}

export function providersPort(): ProvidersPort {
  return window.daniDex;
}
