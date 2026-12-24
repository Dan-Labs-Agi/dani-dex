import { Button, X } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import type { JSX } from "@solidjs/web";
import { onCleanup, Show } from "solid-js";

function focusedOpener(): Element | null {
  const active = document.activeElement;
  const menu = active?.closest("[role=menu]");
  return menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : active;
}

function returnFocus(target: HTMLElement): void {
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      if (target.isConnected && !target.closest("[inert]")) target.focus({ preventScroll: true });
    }),
  );
}

export function WindowPageCard(props: { closeButton: boolean; onClose: () => void; children?: JSX.Element }) {
  const { t } = useText();
  const opener = focusedOpener();
  let card!: HTMLDivElement;
  onCleanup(() => {
    if (opener instanceof HTMLElement) returnFocus(opener);
  });
  return (
    <>
      <div
        class="window-page-veil"
        aria-hidden="true"
        onClick={() => {
          if (!card.querySelector("[data-holds-page]")) props.onClose();
        }}
      />
      <div ref={card} class="window-page window-page-card">
        {props.children}
        <Show when={props.closeButton}>
          <Button
            variant="ghost"
            size="icon-sm"
            class="window-page-card-close"
            aria-label={t("common.close")}
            data-cuelume-tap="close"
            onClick={() => props.onClose()}
          >
            <X aria-hidden="true" />
          </Button>
        </Show>
      </div>
    </>
  );
}
