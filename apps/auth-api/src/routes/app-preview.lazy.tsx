import { DEFAULT_APP_LANGUAGE } from "@dani-dex/contracts/app-language";
import { loadLocale, resolveLocale } from "@dani-dex/i18n";
import { createLazyFileRoute } from "@tanstack/solid-router";
import { createSignal, lazy, onSettled, Show } from "solid-js";

const DaniDexPlayground = lazy(() =>
  Promise.all([
    import("@dani-dex/renderer-preview"),
    loadLocale(resolveLocale(DEFAULT_APP_LANGUAGE, navigator.language)).catch(() => undefined),
  ]).then(([module]) => ({ default: module.DaniDexPlayground })),
);

export const Route = createLazyFileRoute("/app-preview")({ component: AppPreviewPage });

export function AppPreviewPage() {
  const [mounted, setMounted] = createSignal(false);
  onSettled(() => {
    setMounted(true);
  });

  return (
    <div id="root" class="dani-dex-playground-root" data-preview-variant="landing">
      <Show
        when={mounted()}
        fallback={<div class="dani-dex-playground-loading" role="status" aria-label="Loading dani-dex preview" />}
      >
        <DaniDexPlayground variant="landing" />
      </Show>
    </div>
  );
}
