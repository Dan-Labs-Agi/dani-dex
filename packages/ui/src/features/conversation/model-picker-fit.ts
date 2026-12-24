const MODEL_FIT: readonly string[] = ["full", "tight", "short", "cut", "icon", "no-model", "mode-icon", "no-mode"];

function recordingGrowth(row: HTMLElement): number {
  const morph = row.querySelector<HTMLElement>(".voice-morph[data-recording]");
  const slot = morph?.querySelector<HTMLElement>(".voice-morph-slot");
  if (!morph || !slot) return 0;
  return Number.parseFloat(getComputedStyle(morph).getPropertyValue("--voice-bar-width")) - slot.offsetWidth;
}

export function modelPickerFit(row: HTMLElement, remeasure: () => void) {
  let step = 0;
  let sliding = false;
  let released = false;
  const show = (next: number) => {
    step = next;
    if (next === 0) delete row.dataset.modelFit;
    else row.dataset.modelFit = MODEL_FIT[next];
  };
  const fitting = (room: number) => {
    const overflows = () => row.offsetWidth - room > 1;
    while (step < MODEL_FIT.length - 1 && overflows()) show(step + 1);
    if (overflows()) return step;
    while (step > 0) {
      const current = step;
      show(current - 1);
      if (!overflows()) continue;
      show(current);
      break;
    }
    return step;
  };
  const fit = () => {
    if (released || sliding) return;
    step = Math.max(0, MODEL_FIT.indexOf(row.dataset.modelFit ?? ""));
    const from = step;
    const room = row.clientWidth - recordingGrowth(row);
    row.toggleAttribute("data-model-measure", true);
    const to = fitting(room);
    show(from);
    row.getBoundingClientRect();
    row.removeAttribute("data-model-measure");
    if (to === from) return;
    row.getBoundingClientRect();
    show(to);
    row.getBoundingClientRect();
    sliding = true;
    const slides = row.querySelector(".provider-model-trigger")?.getAnimations({ subtree: true }) ?? [];
    void Promise.allSettled(slides.map((slide) => slide.finished)).then(() => {
      sliding = false;
      if (!released) remeasure();
    });
  };
  const stop = () => {
    released = true;
  };
  return { fit, stop };
}
