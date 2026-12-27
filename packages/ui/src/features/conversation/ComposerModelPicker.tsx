import { Badge, Clock3 } from "@dani-dex/ui";
import { ProviderModelPicker } from "@dani-dex/ui/components/ProviderModelPicker";
import { useText } from "@dani-dex/ui/text";
import type { ComponentProps } from "@solidjs/web";
import { createSignal, onCleanup, onSettled, Show } from "solid-js";
import { watchComposerMenuGutter } from "./composer-menu-gutter";
import { modelPickerFit } from "./model-picker-fit";
import { MODEL_PICKER_GUTTER } from "./model-picker-lift";

export interface ComposerPendingModel {
  running: string;
  next: string;
}

export interface ComposerModelPickerProps {
  picker: Omit<ComponentProps<typeof ProviderModelPicker>, "placement" | "variant" | "gutter" | "flip">;
  pending?: ComposerPendingModel | undefined;
}

function fitComposerPicker(toolbar: HTMLElement) {
  const picker = modelPickerFit(toolbar, () => measure());
  const measure = () => {
    for (const part of toolbar.querySelectorAll(
      ":scope > *, .composer-primary-actions > *, .composer-model > *, .provider-model-trigger",
    )) {
      observer.observe(part);
    }
    picker.fit();
  };
  const observer = new ResizeObserver(measure);
  observer.observe(toolbar);
  measure();
  return () => {
    observer.disconnect();
    picker.stop();
    delete toolbar.dataset.modelFit;
  };
}

export function ComposerModelPicker(props: ComposerModelPickerProps) {
  const { t } = useText();
  const [gutter, setGutter] = createSignal(MODEL_PICKER_GUTTER);
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    const toolbar = root?.closest<HTMLElement>(".composer-toolbar");
    // The gap and its re-measurement live in one place now, shared with the add menu, the mode menu and the context
    // meter: measured against the composer and every notice box that has real height, so the panel clears a banner
    // drawn above a zero-height stack instead of landing on it. Nothing here may skip that measurement - the toolbar
    // is only needed for the width fit, so a missing toolbar no longer returns early.
    let stopGutter: () => void = () => undefined;
    let frame = 0;
    const start = (attempt = 0): void => {
      const pill = root?.querySelector<HTMLElement>(".provider-model-trigger");
      if (pill) {
        stopGutter = watchComposerMenuGutter(pill, setGutter);
        return;
      }
      // The pill is a child component and can appear a frame after this runs.
      if (attempt < 10) frame = requestAnimationFrame(() => start(attempt + 1));
    };
    start();
    const stopFit = toolbar ? fitComposerPicker(toolbar) : undefined;
    onCleanup(() => {
      cancelAnimationFrame(frame);
      stopGutter();
      stopFit?.();
    });
    return stopFit;
  });
  return (
    <div ref={root} class="composer-model">
      <Show when={props.pending}>
        {(change) => {
          const detail = () => t("conversation.header.modelNextTurnDetail", change());
          return (
            <Badge variant="info-light" class="composer-model-pending" role="status" title={detail()}>
              <Clock3 aria-hidden="true" />
              <span class="composer-model-pending-text">{t("conversation.header.modelNextTurn")}</span>
              <span class="sr-only">{detail()}</span>
            </Badge>
          );
        }}
      </Show>
      {/* Never flip: below the pill there is only the composer, so a flip under a tall stack would put the panel
          back on top of it. The panel clamps its own height to the room above instead. */}
      <ProviderModelPicker {...props.picker} placement="top-end" gutter={gutter()} flip={false} />
    </div>
  );
}
