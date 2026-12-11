// @vitest-environment node
import type { ClientAgentModelOption } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { findModelOption } from "@openbot/ui/components/provider-accounts";
import { sameModelRoute } from "@openbot/ui/components/provider-model-options";

const ONE = "custom:dani-free:dani-free-auto";
const TWO = "custom:dani-free-cloud:dani-auto-cloud";

const row = (id: string, name: string): ClientAgentModelOption =>
  ({ provider: "dani", id, name, description: "", defaultReasoningEffort: "medium", supportedReasoningEfforts: [] }) as ClientAgentModelOption;

const listed = [row(ONE, "Model 1"), row(TWO, "Model 2")];

describe("a route id", () => {
  it("matches itself and a bare model id, but never the other route", () => {
    expect(sameModelRoute(ONE, ONE)).toBe(true);
    expect(sameModelRoute(ONE, "dani-free-auto")).toBe(true);
    expect(sameModelRoute("dani-free-auto", ONE)).toBe(true);
    expect(sameModelRoute(ONE, TWO)).toBe(false);
  });

  it("keeps two routes apart when they answer with one model id", () => {
    const shared = ["custom:dani-free:dani-auto", "custom:dani-free-cloud:dani-auto"];
    expect(sameModelRoute(shared[0] as string, shared[1] as string)).toBe(false);
    expect(sameModelRoute(shared[0] as string, "dani-auto")).toBe(true);
  });

  it("resolves a bare id to its row instead of to nothing", () => {
    expect(findModelOption(listed, undefined, "dani", ONE)?.name).toBe("Model 1");
    expect(findModelOption(listed, undefined, "dani", TWO)?.name).toBe("Model 2");
    expect(findModelOption(listed, undefined, "dani", "dani-free-auto")?.name).toBe("Model 1");
    expect(findModelOption(listed, undefined, "dani", "dani-auto-cloud")?.name).toBe("Model 2");
  });

  it("prefers the row that carries the endpoint when both are listed", () => {
    const sameModel = [row("custom:dani-free:dani-auto", "Model 1"), row("custom:dani-free-cloud:dani-auto", "Model 2")];
    expect(findModelOption(sameModel, undefined, "dani", "custom:dani-free-cloud:dani-auto")?.name).toBe("Model 2");
    expect(findModelOption(sameModel, undefined, "dani", "custom:dani-free:dani-auto")?.name).toBe("Model 1");
  });
});
