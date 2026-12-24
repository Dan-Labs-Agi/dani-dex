import { Button, X } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import type { JSX } from "@solidjs/web";
import { onCleanup, onSettled, Show } from "solid-js";
import { type WindowPage, windowPageCardTitle, windowPageKind } from "./window-page-context";

const BEHIND = ".window-rail, .server-rail, .sidebar, .left-panel-resizer, .agent-dock, .agent-dock-strip";

function holdBehind(card: HTMLElement): () => void {
  const shell = card.closest(".app-window");
  const frame = card.parentElement;
  if (!shell || !frame) return () => undefined;
  const held = new Set<HTMLElement>();
  const hold = () => {
    for (const element of shell.querySelectorAll<HTMLElement>(BEHIND)) {
      if (element.inert || card.contains(element)) continue;
      element.inert = true;
      held.add(element);
    }
  };
  hold();
  const observer = new MutationObserver(hold);
  observer.observe(frame, { childList: true });
  return () => {
    observer.disconnect();
    for (const element of held) element.inert = false;
  };
}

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

export function WindowPageCard(props: { page: WindowPage; onClose: () => void; children?: JSX.Element }) {
  const { t } = useText();
  const title = () => {
    const key = windowPageCardTitle(props.page);
    return key && t(key);
  };
  const opener = focusedOpener();
  let card!: HTMLDialogElement;
  let pressClosesPopup = false;
  onSettled(() => holdBehind(card));
  onSettled(() => {
    const readPopup = () => {
      pressClosesPopup = card.querySelector('[aria-haspopup][aria-expanded="true"]') !== null;
    };
    window.addEventListener("pointerdown", readPopup, true);
    return () => window.removeEventListener("pointerdown", readPopup, true);
  });
  onCleanup(() => {
    if (opener instanceof HTMLElement) returnFocus(opener);
  });
  return (
    <>
      <div
        class="window-page-veil"
        aria-hidden="true"
        onMouseDown={(event) => {
          if (pressClosesPopup) event.preventDefault();
        }}
        onClick={() => {
          if (pressClosesPopup || card.querySelector("[data-holds-page]")) return;
          props.onClose();
        }}
      />
      <dialog ref={card} open class="window-page window-page-card" aria-modal="true" aria-label={title()}>
        {props.children}
        <Show when={windowPageKind(props.page) !== "settings"}>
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
      </dialog>
    </>
  );
}
