/**
 * The composer's model menu opens upward from the model pill, and the pill lives inside the composer. Anchored
 * to the pill alone the menu lands on top of the composer and on any notice banner above it, so the text under
 * it is covered instead of wrapped. This is the extra gap, in pixels, that lifts the menu clear of the whole
 * composer stack: the distance from the pill's top edge to the top of the stack, added to the ordinary gap.
 */
export const MODEL_PICKER_GUTTER = 8;

export function modelPickerLift(pillTop: number, stackTop: number): number {
  if (!Number.isFinite(pillTop) || !Number.isFinite(stackTop)) return 0;
  const lift = pillTop - stackTop;
  return lift > 0 ? lift : 0;
}

/** The gutter handed to the popover: the ordinary gap plus the lift, so the menu's bottom edge clears the stack. */
export function modelPickerGutter(pillTop: number, stackTop: number): number {
  return MODEL_PICKER_GUTTER + modelPickerLift(pillTop, stackTop);
}

/**
 * The highest box the menu must clear: the smallest top among the boxes that actually occupy space. A wrapper with
 * no height (an empty notice stack reports top === bottom) says nothing about where content starts, so it is
 * skipped, and a banner drawn outside its wrapper is still found by its own box.
 */
export function anchorTop(composerTop: number, boxes: readonly { top: number; height: number }[]): number {
  let top = composerTop;
  for (const box of boxes) {
    if (!Number.isFinite(box.top) || !(box.height > 1)) continue;
    if (box.top < top) top = box.top;
  }
  return top;
}
