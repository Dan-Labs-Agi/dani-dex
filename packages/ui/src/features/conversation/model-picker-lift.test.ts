import { describe, expect, it } from "vitest";
import { anchorTop, MODEL_PICKER_GUTTER, modelPickerGutter, modelPickerLift } from "./model-picker-lift";

// Measured from the window in the bug report: model pill top 746, composer top 696, notice banner 645 to 695.
const PILL_TOP = 746;
const COMPOSER_TOP = 696;
const STACK_TOP_WITH_BANNER = 645;

describe("model picker lift", () => {
  it("lifts the menu clear of the composer when no notice is showing", () => {
    expect(modelPickerLift(PILL_TOP, COMPOSER_TOP)).toBe(50);
    expect(modelPickerGutter(PILL_TOP, COMPOSER_TOP)).toBe(58);
    expect(PILL_TOP - modelPickerGutter(PILL_TOP, COMPOSER_TOP)).toBe(COMPOSER_TOP - MODEL_PICKER_GUTTER);
  });

  it("lifts past a notice banner as well", () => {
    expect(modelPickerLift(PILL_TOP, STACK_TOP_WITH_BANNER)).toBe(101);
    const bottom = PILL_TOP - modelPickerGutter(PILL_TOP, STACK_TOP_WITH_BANNER);
    expect(bottom).toBe(STACK_TOP_WITH_BANNER - MODEL_PICKER_GUTTER);
    expect(bottom).toBeLessThan(STACK_TOP_WITH_BANNER);
  });

  it("never pulls the menu down onto the stack", () => {
    expect(modelPickerLift(COMPOSER_TOP, PILL_TOP)).toBe(0);
    expect(modelPickerGutter(COMPOSER_TOP, PILL_TOP)).toBe(MODEL_PICKER_GUTTER);
  });

  it("keeps the ordinary gap when a measurement is missing", () => {
    expect(modelPickerGutter(Number.NaN, STACK_TOP_WITH_BANNER)).toBe(MODEL_PICKER_GUTTER);
    expect(modelPickerGutter(PILL_TOP, Number.POSITIVE_INFINITY)).toBe(MODEL_PICKER_GUTTER);
  });
});

describe("anchorTop", () => {
  it("skips a wrapper that reports no height", () => {
    expect(anchorTop(COMPOSER_TOP, [{ top: COMPOSER_TOP, height: 0 }])).toBe(COMPOSER_TOP);
  });

  it("uses a banner drawn above a zero-height wrapper", () => {
    expect(
      anchorTop(COMPOSER_TOP, [
        { top: COMPOSER_TOP, height: 0 },
        { top: STACK_TOP_WITH_BANNER, height: 50 },
      ]),
    ).toBe(STACK_TOP_WITH_BANNER);
  });

  it("falls back to the composer when there is nothing above it", () => {
    expect(anchorTop(COMPOSER_TOP, [])).toBe(COMPOSER_TOP);
  });

  it("ignores a box below the composer", () => {
    expect(anchorTop(COMPOSER_TOP, [{ top: 800, height: 40 }])).toBe(COMPOSER_TOP);
  });

  it("takes the highest of several real boxes", () => {
    expect(
      anchorTop(COMPOSER_TOP, [
        { top: 690, height: 20 },
        { top: STACK_TOP_WITH_BANNER, height: 30 },
        { top: 700, height: 10 },
      ]),
    ).toBe(STACK_TOP_WITH_BANNER);
  });

  it("ignores a box with an unmeasurable top", () => {
    expect(anchorTop(COMPOSER_TOP, [{ top: Number.NaN, height: 40 }])).toBe(COMPOSER_TOP);
  });
});
