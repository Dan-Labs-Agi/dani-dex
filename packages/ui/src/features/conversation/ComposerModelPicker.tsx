import { Badge, Clock3 } from "@dani-dex/ui";
import { ProviderModelPicker } from "@dani-dex/ui/components/ProviderModelPicker";
import { useText } from "@dani-dex/ui/text";
import type { ComponentProps } from "@solidjs/web";
import { createSignal, onCleanup, onSettled, Show } from "solid-js";
import { modelPickerFit } from "./model-picker-fit";
import { MODEL_PICKER_GUTTER, modelPickerGutter } from "./model-picker-lift";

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
    const composer = toolbar?.closest<HTMLElement>(".composer");
    if (!toolbar || !composer) return undefined;
    // The panel opens upward from the pill, which sits inside the composer, so it has to clear everything above the
    // composer: the composer itself and the notice stack. Those two are SIBLINGS inside .composer-wrap, not parent
    // and child, so the stack is looked for beside the composer. Getting this wrong leaves the menu at its default
    // gap, sitting on the composer and on the model button - which is the bug this code exists to fix.
    const noticeStack = () => composer.parentElement?.querySelector<HTMLElement>(":scope > .composer-stack") ?? null;
    const measureGutter = () => {
      const pill = toolbar.querySelector<HTMLElement>(".provider-model-trigger");
      if (!pill) return;
      const composerTop = composer.getBoundingClientRect().top;
      const stackTop = noticeStack()?.getBoundingClientRect().top;
      const top = stackTop !== undefined && stackTop < composerTop ? stackTop : composerTop;
      setGutter(modelPickerGutter(pill.getBoundingClientRect().top, top));
    };
    measureGutter();
    const liftObserver = new ResizeObserver(measureGutter);
    liftObserver.observe(composer);
    const stack = noticeStack();
    if (stack) liftObserver.observe(stack);
    window.addEventListener("resize", measureGutter);
    // Positions move without a size change (the transcript growing pushes the composer down), so measure again on
    // the interaction that opens the menu rather than trusting a measurement taken at mount.
    toolbar.addEventListener("pointerdown", measureGutter, true);
    toolbar.addEventListener("focusin", measureGutter, true);
    onCleanup(() => {
      liftObserver.disconnect();
      window.removeEventListener("resize", measureGutter);
      toolbar.removeEventListener("pointerdown", measureGutter, true);
      toolbar.removeEventListener("focusin", measureGutter, true);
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
