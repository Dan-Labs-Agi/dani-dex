import { Badge, Clock3 } from "@dani-dex/ui";
import { ProviderModelPicker } from "@dani-dex/ui/components/ProviderModelPicker";
import { useText } from "@dani-dex/ui/text";
import type { ComponentProps } from "@solidjs/web";
import { onSettled, Show } from "solid-js";
import { modelPickerFit } from "./model-picker-fit";

export interface ComposerPendingModel {
  running: string;
  next: string;
}

export interface ComposerModelPickerProps {
  picker: Omit<ComponentProps<typeof ProviderModelPicker>, "placement" | "variant">;
  pending?: ComposerPendingModel | undefined;
}

function fitComposerPicker(toolbar: HTMLElement) {
  const overflows = () => {
    const trigger = toolbar.querySelector<HTMLElement>(".composer-model .provider-model-trigger");
    const room = trigger?.parentElement;
    return trigger && room ? trigger.offsetWidth - room.clientWidth > 1 : false;
  };
  const picker = modelPickerFit(toolbar, overflows, () => measure());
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
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    const toolbar = root?.closest<HTMLElement>(".composer-toolbar");
    return toolbar ? fitComposerPicker(toolbar) : undefined;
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
      <ProviderModelPicker {...props.picker} placement="top-end" />
    </div>
  );
}
