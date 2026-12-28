import { describe, expect, it } from "vitest";
import { isDaniRouteModel } from "../agent-service-rules";

describe("isDaniRouteModel", () => {
  it("recognises every id a Dani free route is stored under", () => {
    for (const model of [
      "custom:dani-auto",
      "custom:dani-free:dani-free-auto",
      "custom:dani-free-cloud:dani-auto-cloud",
      "dani-free/dani-free-auto",
    ])
      expect(isDaniRouteModel(model)).toBe(true);
  });

  it("leaves another provider's model alone", () => {
    for (const model of [
      "custom:openrouter-ds31:mistralai/mistral-small-2603",
      "openrouter-ds31/mistralai/mistral-small-2603",
      null,
    ])
      expect(isDaniRouteModel(model)).toBe(false);
  });
});
