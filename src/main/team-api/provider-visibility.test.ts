import { describe, expect, it } from "vitest";
import { isPeerHiddenProvider, legacyProviderView } from "./provider-visibility";

describe("Dani for older peers", () => {
  it("does not hide Dani or Hermes agents from an older protocol", () => {
    expect(isPeerHiddenProvider("dani", 1)).toBe(false);
    expect(isPeerHiddenProvider("hermes", 7)).toBe(false);
  });

  it("still hides other providers the peer cannot name", () => {
    expect(isPeerHiddenProvider("cursor", 1)).toBe(true);
  });

  it("shows an older peer a provider it can render", () => {
    const view = legacyProviderView({ id: "a1", provider: "dani" }, new Set());
    expect(view).toEqual({ id: "a1", provider: "codex" });
  });
});

describe("agentForPeer", () => {
  it("swaps Dani for a provider an older peer can render and leaves current peers alone", async () => {
    const { agentForPeer } = await import("./provider-visibility");
    expect(agentForPeer({ provider: "dani" }, 1)).toEqual({ provider: "codex" });
    expect(agentForPeer({ provider: "dani" }, 10)).toEqual({ provider: "dani" });
  });
});

describe("status and model rows for older peers", () => {
  it("drops Dani provider rows, auth kinds and model rows instead of rewriting them", () => {
    const status = legacyProviderView(
      {
        providers: [
          { id: "dani", state: "available" },
          { id: "codex", state: "available" },
        ],
        auth: { kind: "dani" },
      },
      new Set(),
    ) as { providers: { id: string }[]; auth: unknown };
    expect(status.providers.map((row) => row.id)).toEqual(["codex"]);
    expect(status.auth).toEqual({ kind: "unknown" });
    const models = legacyProviderView(
      [{ provider: "dani", id: "dani/auto", supportedReasoningEfforts: [] }],
      new Set(),
    );
    expect(models).toEqual([]);
  });
});
