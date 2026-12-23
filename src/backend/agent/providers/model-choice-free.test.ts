import type { AgentModelOption } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { startingModel } from "./model-choice";

const model = (id: string, name: string): AgentModelOption => ({
  provider: "dani",
  id,
  name,
  description: "",
  defaultReasoningEffort: "medium",
  supportedReasoningEfforts: [],
});

describe("startingModel on the Dani harness", () => {
  it("starts on a free model, not the first of the provider dump", () => {
    const models = [model("mistralai/mistral-large", "Mistral Large"), model("google/gemma-4:free", "Gemma")];
    expect(startingModel("dani", models, { provider: "dani", model: null })?.id).toBe("google/gemma-4:free");
  });

  it("prefers Dani Auto when it is listed", () => {
    const models = [model("google/gemma-4:free", "Gemma"), model("dani/auto", "Dani Auto")];
    expect(startingModel("dani", models, { provider: "dani", model: null })?.id).toBe("dani/auto");
  });

  it("starts a hermes agent on the route's own free model, not a free model from the harness dump", () => {
    // The managed harness lists its own catalogue, including Nous Portal models whose ids end in ":free".
    // The managed route only serves the dani-* ids, so an agent started on "nous:...:free" cannot answer:
    // every turn fails with model_resolution_failed and the person sees an empty reply.
    const hermes = (id: string, name: string): AgentModelOption => ({ ...model(id, name), provider: "hermes" });
    const models = [hermes("nous:upstage/solar-mini-4-5:free", "Solar Mini"), hermes("dani-free-auto", "Dani One")];
    expect(startingModel("hermes", models, { provider: "hermes", model: null })?.id).toBe("dani-free-auto");
  });

  it("starts on the endpoint own model when the harness lists it in the custom form", () => {
    // What the app actually stores for a served model: custom:<endpoint>:<route id>. A crew agent created without
    // an explicit model landed on the harness free model instead, and every turn failed with
    // model_resolution_failed. The served id must win.
    const dani = (id: string, name: string): AgentModelOption => ({ ...model(id, name), provider: "dani" });
    const models = [
      dani("nous:upstage/solar-mini-4-5:free", "Solar Mini"),
      dani("custom:dani-free:dani-free-auto", "Model 1"),
    ];
    expect(startingModel("dani", models, { provider: "dani", model: null })?.id).toBe(
      "custom:dani-free:dani-free-auto",
    );
  });

  it("keeps a harness free model when the route serves none of its own", () => {
    const hermes = (id: string, name: string): AgentModelOption => ({ ...model(id, name), provider: "hermes" });
    const models = [hermes("nous:upstage/solar-mini-4-5:free", "Solar Mini")];
    expect(startingModel("hermes", models, { provider: "hermes", model: null })?.id).toBe(
      "nous:upstage/solar-mini-4-5:free",
    );
  });
});
