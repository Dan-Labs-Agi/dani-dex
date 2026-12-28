import type { AgentStatus, CustomProviderSummary } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { createRoot } from "solid-js";
import { describe, expect, it } from "vitest";
import { createProviderModelRails } from "./provider-model-rails";

const agentStatus: AgentStatus = {
  phase: "idle",
  cliVersion: null,
  auth: { kind: "unknown" },
  capabilities: { chat: "unavailable", browser: "unavailable", computerUse: "unavailable" },
  message: null,
  fullAccess: true,
};
const t = translateFor("en");
const text = { t, sourceText: (value: string) => value };

function endpoint(id: string, name: string, models: CustomProviderSummary["models"] = []): CustomProviderSummary {
  return { id, name, models, baseUrl: "https://example.test", hasApiKey: false };
}

describe("provider model rails", () => {
  it("groups the two fixed routes before connection and hides retired routes", () => {
    createRoot((dispose) => {
      try {
        const rails = createProviderModelRails(
          {
            provider: "dani",
            value: "dani-free-auto",
            modelOptions: [],
            agentStatus,
            customProviders: [
              endpoint("dani-free-cloud", "Cloud", [{ id: "cloud-auto", name: "Cloud Auto" }]),
              endpoint("dani-free-retired", "Retired"),
              endpoint("dani-free", "Local"),
            ],
          },
          text,
        );
        expect(rails.railKeys().slice(0, 6)).toEqual([
          "custom:dani-model",
          "claude",
          "codex",
          "opencode",
          "kilocode",
          "openrouter",
        ]);
        expect(rails.entryName("custom:dani-free")).toBe("Model 1");
        expect(rails.railKeys()).not.toContain("custom:dani-free-retired");
        // The cloud endpoint is retired with the Model 2 removal, so a leftover entry is hidden like any other
        // retired route rather than offered as a second row.
        expect(rails.modelKeys()).toEqual(["custom:dani-free"]);
        expect(rails.activeKey()).toBe("custom:dani-free");
        expect(rails.flatRowOption("custom:dani-free")?.id).toBe("custom:dani-free:dani-free-auto");
        expect(rails.flatRowOption("custom:dani-free-cloud")).toBeUndefined();
      } finally {
        dispose();
      }
    });
  });

  it("uses the generic heading for an endpoint named with a URL", () => {
    createRoot((dispose) => {
      try {
        const rails = createProviderModelRails(
          {
            provider: "codex",
            value: "gpt-5",
            modelOptions: [],
            agentStatus,
            customProviders: [endpoint("local", "https://example.test")],
          },
          text,
        );
        expect(rails.entryName("custom:local")).toBe(t("provider.picker.customEndpoint"));
      } finally {
        dispose();
      }
    });
  });
});
