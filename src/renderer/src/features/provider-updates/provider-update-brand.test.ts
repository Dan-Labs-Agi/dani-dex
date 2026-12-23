// @vitest-environment node

import type { AgentProviderId, ProviderRuntimeStatus } from "@dani-dex/contracts/ipc";
import { presentProviderUpdate } from "@dani-dex/ui/features/provider-updates/provider-update";
import { describe, expect, it } from "vitest";

const runtime = (over: Partial<ProviderRuntimeStatus>): ProviderRuntimeStatus => ({
  phase: "ready",
  progress: null,
  message: null,
  version: "1.19.6",
  ...over,
});

function presentation(provider: AgentProviderId) {
  return presentProviderUpdate({
    provider,
    name: "OpenCode",
    runtime: runtime({ availableVersion: "2.6.3" }),
    availableVersion: "2.6.3",
  });
}

describe("an update notice on screen", () => {
  it("names nothing but Dani and shows no version number", () => {
    // The rule since 25 September: no provider name, CLI name or version number is ever visible. The card that broke
    // it read "OpenCode update available v1.19.6 to v2.6.3" on the first screen a stranger sees.
    for (const provider of ["kilocode", "opencode"] as const) {
      const shown = presentation(provider);
      const onScreen = `${shown.title} ${shown.detail} ${shown.actionLabel ?? ""}`;
      expect(onScreen).not.toMatch(/opencode/iu);
      expect(onScreen).not.toMatch(/kilocode/iu);
      expect(onScreen).not.toMatch(/\d+\.\d+/u);
      expect(shown.title).toContain("Dani");
    }
  });
});
