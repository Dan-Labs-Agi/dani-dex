interface ImportMetaEnv {
  readonly VITE_OPENBOT_API_URL: string;
  readonly VITE_OPENBOT_WEB_URL: string;
  readonly VITE_OPENBOT_X_RULES_URL: string;
  readonly VITE_OPENBOT_ANALYTICS_URL: string;
}

declare const __DANI_DEX_X_NOTES__: boolean;

declare var daniDexRefs: Map<string, WeakRef<Element>> | undefined;
