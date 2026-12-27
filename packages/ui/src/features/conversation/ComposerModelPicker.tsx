import { Badge, Clock3 } from "@dani-dex/ui";
import { ProviderModelPicker } from "@dani-dex/ui/components/ProviderModelPicker";
import { useText } from "@dani-dex/ui/text";
import type { ComponentProps } from "@solidjs/web";
import { createSignal, onCleanup, onSettled, Show } from "solid-js";
import { modelPickerFit } from "./model-picker-fit";
import { modelPickerGutter } from "./model-picker-lift";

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
  const [gutter, setGutter] = createSignal(0);
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    const toolbar = root?.closest<HTMLElement>(".composer-toolbar");
    if (!toolbar) return undefined;
    // The panel opens upward from the pill, which sits inside the composer, so measure how far the pill is below
    // the top of the composer stack and lift the panel by that much. Without it the menu covers the composer and
    // any notice banner above it. Re-measured when the stack changes size (a banner appearing, a queue opening).
    const measureGutter = () => {
      const pill = toolbar.querySelector<HTMLElement>(".provider-model-trigger");
      const stack = toolbar.closest<HTMLElement>(".composer-stack");
      if (!pill || !stack) return;
      setGutter(modelPickerGutter(pill.getBoundingClientRect().top, stack.getBoundingClientRect().top));
    };
    measureGutter();
    const stack = toolbar.closest<HTMLElement>(".composer-stack");
    const liftObserver = new ResizeObserver(measureGutter);
    if (stack) liftObserver.observe(stack);
    liftObserver.observe(toolbar);
    window.addEventListener("resize", measureGutter);
    onCleanup(() => {
      liftObserver.disconnect();
      window.removeEventListener("resize", measureGutter);
    });
    return fitComposerPicker(toolbar);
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
