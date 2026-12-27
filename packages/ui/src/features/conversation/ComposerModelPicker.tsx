import { Badge, Clock3 } from "@dani-dex/ui";
import { ProviderModelPicker } from "@dani-dex/ui/components/ProviderModelPicker";
import { useText } from "@dani-dex/ui/text";
import type { ComponentProps } from "@solidjs/web";
import { createSignal, onCleanup, Show } from "solid-js";
import { modelPickerFit } from "./model-picker-fit";
import { anchorTop, MODEL_PICKER_GUTTER, modelPickerGutter } from "./model-picker-lift";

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

const NOTICE_BOXES =
  ".composer-stack, .composer-notice, .composer-stack-card, .agent-queue-panel, .awaiting-replies, .composer-reply-preview";

export function ComposerModelPicker(props: ComposerModelPickerProps) {
  const { t } = useText();
  const [gutter, setGutter] = createSignal(MODEL_PICKER_GUTTER);
  let stopMeasuring: (() => void) | undefined;

  /**
   * Started from the ref callback, not from a lifecycle hook. This used to run in onSettled behind two element
   * lookups, and when either lookup came back empty the whole block returned early: no measurement, no cleanup,
   * and the menu kept its default gap and sat on the composer. The only lookup allowed to matter now is the
   * composer itself; without it the ordinary gap stands, which is the old behaviour rather than a zero gap.
   */
  const startMeasuring = (element: HTMLElement): void => {
    stopMeasuring?.();
    const composer = element.closest<HTMLElement>(".composer");
    if (!composer) return;
    const measure = () => {
      const pill = element.querySelector<HTMLElement>(".provider-model-trigger");
      if (!pill) return;
      const wrap = composer.parentElement ?? composer;
      // Every notice box with real height counts, even when its wrapper reports none: on the real window the stack
      // measures top 727 / bottom 727 while the banner is drawn above it. Being a little too high is harmless; being
      // too low is the bug. So no box is discarded for where it sits, only for having no height.
      const boxes = [composer, ...Array.from(wrap.querySelectorAll<HTMLElement>(NOTICE_BOXES))];
      setGutter(
        modelPickerGutter(
          pill.getBoundingClientRect().top,
          anchorTop(
            composer.getBoundingClientRect().top,
            boxes.map((box) => box.getBoundingClientRect()),
          ),
        ),
      );
    };
    // ResizeObserver delivers an initial callback, so this also covers the case where the pill has not rendered yet.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(composer);
    if (composer.parentElement) observer.observe(composer.parentElement);
    const toolbar = element.closest<HTMLElement>(".composer-toolbar");
    const stopFit = toolbar ? fitComposerPicker(toolbar) : undefined;
    // Positions move without a size change (the transcript growing pushes the composer down), so measure again on
    // the interaction that opens the menu instead of trusting a measurement taken at mount.
    composer.addEventListener("pointerdown", measure, true);
    composer.addEventListener("focusin", measure, true);
    window.addEventListener("resize", measure);
    stopMeasuring = () => {
      observer.disconnect();
      stopFit?.();
      composer.removeEventListener("pointerdown", measure, true);
      composer.removeEventListener("focusin", measure, true);
      window.removeEventListener("resize", measure);
    };
  };
  onCleanup(() => stopMeasuring?.());
  return (
    <div
      ref={(element) => {
        startMeasuring(element);
      }}
      class="composer-model"
    >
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
