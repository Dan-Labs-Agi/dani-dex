// @vitest-environment node
import type { ClientAgentModelOption } from "@dani-dex/contracts/ipc";
import { findModelOption } from "@dani-dex/ui/components/provider-accounts";
import { sameModelRoute } from "@dani-dex/ui/components/provider-model-options";
import { describe, expect, it } from "vitest";

const ONE = "custom:dani-free:dani-free-auto";
const TWO = "custom:dani-free-cloud:dani-auto-cloud";

const row = (id: string, name: string): ClientAgentModelOption => ({
  provider: "dani",
  id,
  name,
  description: "",
  defaultReasoningEffort: "medium",
  supportedReasoningEfforts: [],
});

const listed = [row(ONE, "Model 1"), row(TWO, "Model 2")];

describe("a route id", () => {
  it("matches itself and a bare model id, but never the other route", () => {
    expect(sameModelRoute(ONE, ONE)).toBe(true);
    expect(sameModelRoute(ONE, "dani-free-auto")).toBe(true);
    expect(sameModelRoute("dani-free-auto", ONE)).toBe(true);
    expect(sameModelRoute(ONE, TWO)).toBe(false);
  });

  it("keeps two routes apart when they answer with one model id", () => {
    const first = "custom:dani-free:dani-auto";
    const second = "custom:dani-free-cloud:dani-auto";
    expect(sameModelRoute(first, second)).toBe(false);
    expect(sameModelRoute(first, "dani-auto")).toBe(true);
  });

  it("resolves a bare id to its row instead of to nothing", () => {
    expect(findModelOption(listed, undefined, "dani", ONE)?.name).toBe("Model 1");
    expect(findModelOption(listed, undefined, "dani", TWO)?.name).toBe("Model 2");
    expect(findModelOption(listed, undefined, "dani", "dani-free-auto")?.name).toBe("Model 1");
    expect(findModelOption(listed, undefined, "dani", "dani-auto-cloud")?.name).toBe("Model 2");
  });

  it("prefers the row that carries the endpoint when both are listed", () => {
    const sameModel = [
      row("custom:dani-free:dani-auto", "Model 1"),
      row("custom:dani-free-cloud:dani-auto", "Model 2"),
    ];
    expect(findModelOption(sameModel, undefined, "dani", "custom:dani-free-cloud:dani-auto")?.name).toBe("Model 2");
    expect(findModelOption(sameModel, undefined, "dani", "custom:dani-free:dani-auto")?.name).toBe("Model 1");
  });
});

describe("a harness-reported model id", () => {
  it("is a bare model, never an endpoint with no model", () => {
    // The harness reports its ids as custom:<model> (one colon). If that were read as custom:<endpoint>:<model>
    // it would become endpoint "dani-auto" with an empty model, which is how a live harness once listed nothing.
    expect(sameModelRoute("custom:dani-auto", "dani-auto")).toBe(true);
    expect(sameModelRoute("custom:dani-auto", "custom:dani-free:")).toBe(false);
  });

  it("still keeps two stored endpoints apart", () => {
    expect(sameModelRoute("custom:dani-free:dani-free-auto", "custom:dani-auto:dani-free-auto")).toBe(false);
  });
});
