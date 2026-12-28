interface ImportMetaEnv {
  readonly VITE_DANI_DEX_API_URL: string;
  readonly VITE_DANI_DEX_WEB_URL: string;
  readonly VITE_DANI_DEX_X_RULES_URL: string;
  readonly VITE_DANI_DEX_ANALYTICS_URL: string;
}

declare const __DANI_DEX_X_NOTES__: boolean;

declare var daniDexRefs: Map<string, WeakRef<Element>> | undefined;
