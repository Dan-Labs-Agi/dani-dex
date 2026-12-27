import { anchorTop, MODEL_PICKER_GUTTER, modelPickerGutter } from "./model-picker-lift";

/**
 * Every menu in the composer opens upward from a trigger inside the composer, so with the ordinary gap it lands on
 * the composer and on any notice above it - the sentence in a banner disappears behind the panel and comes back out
 * the other side. The model menu learned this first; this is the same rule for the rest of them.
 */
const NOTICE_BOXES =
  ".composer-stack, .composer-notice, .composer-stack-card, .agent-queue-panel, .awaiting-replies, .composer-reply-preview";

/** The gap a composer menu needs so its bottom edge clears the composer and every notice showing above it. */
export function composerMenuGutter(anchor: HTMLElement): number {
  const composer = anchor.closest<HTMLElement>(".composer");
  if (!composer) return MODEL_PICKER_GUTTER;
  const wrap = composer.parentElement ?? composer;
  const boxes = [composer, ...Array.from(wrap.querySelectorAll<HTMLElement>(NOTICE_BOXES))];
  return modelPickerGutter(
    anchor.getBoundingClientRect().top,
    anchorTop(
      composer.getBoundingClientRect().top,
      boxes.map((box) => box.getBoundingClientRect()),
    ),
  );
}

/**
 * Keeps the gap current: measured as soon as the trigger exists, again whenever the composer or its wrapper changes
 * size, and again on the interaction that opens the menu, because the transcript growing moves the composer without
 * changing its size. Returns a stop function.
 */
export function watchComposerMenuGutter(anchor: HTMLElement, onChange: (gutter: number) => void): () => void {
  const composer = anchor.closest<HTMLElement>(".composer");
  const measure = () => onChange(composerMenuGutter(anchor));
  measure();
  if (!composer) return () => undefined;
  const observer = new ResizeObserver(measure);
  observer.observe(composer);
  if (composer.parentElement) observer.observe(composer.parentElement);
  composer.addEventListener("pointerdown", measure, true);
  composer.addEventListener("focusin", measure, true);
  window.addEventListener("resize", measure);
  return () => {
    observer.disconnect();
    composer.removeEventListener("pointerdown", measure, true);
    composer.removeEventListener("focusin", measure, true);
    window.removeEventListener("resize", measure);
  };
}
