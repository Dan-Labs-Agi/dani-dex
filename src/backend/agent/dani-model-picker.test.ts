// @vitest-environment node

import { isFreeModel } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { HOSTED_MODEL_ENTRIES, hostedPickerModelId } from "./../hermes-models";
import { DANI_MODEL_ORDER, FALLBACK_MODELS, PREFERRED_MODEL_ORDER } from "./provider-models";

describe("Dani's entries in the picker", () => {
  const dani = FALLBACK_MODELS.filter((model) => model.provider === "dani");

  it("names the rows the harness lists, with our names", () => {
    expect(dani.map((model) => [model.id, model.name])).toEqual([
      ["custom:dani-auto:dani-auto", "Dani Auto"],
      ["custom:dani-free:dani-free", "Dani Free"],
      ["custom:dani-free-fast:dani-free-fast", "Dani Free Fast"],
    ]);
  });

  it("uses exactly the ids Hermes gives the app's own named endpoint", () => {
    expect(dani.map((model) => model.id)).toEqual(HOSTED_MODEL_ENTRIES.map(hostedPickerModelId));
  });

  it("puts Dani Auto above the two it routes to", () => {
    const rank = PREFERRED_MODEL_ORDER.get("dani");
    expect(rank).toBeDefined();
    if (!rank) return;
    const ordered = [...dani].sort((left, right) => rank(left) - rank(right));
    expect(ordered.map((model) => model.id)).toEqual([...DANI_MODEL_ORDER]);
  });

  it("keeps every one of them a free model, the router included", () => {
    for (const model of dani) expect(isFreeModel(model)).toBe(true);
  });

  it("describes them as free models rather than naming anything upstream", () => {
    for (const model of dani) {
      expect(model.description.toLowerCase()).not.toMatch(/nvidia|nemotron|openrouter|kilo|opencode|gpt|claude/u);
    }
  });
});
