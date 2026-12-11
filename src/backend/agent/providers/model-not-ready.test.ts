import { describe, expect, it } from "vitest";
import { providerNotReadyText } from "./model-tools";

describe("providerNotReadyText", () => {
  it("tells a person how to install a provider the app can download", () => {
    const text = providerNotReadyText(
      "custom:dani-free:dani-free-auto",
      "Dani",
      { id: "dani", off: false, state: "not-installed", message: null },
      "dani",
    );
    expect(text).toContain("Dani is not installed");
    expect(text).toContain("Download it in Providers");
  });

  it("keeps the plain sentence for a provider with no download of its own", () => {
    const text = providerNotReadyText(
      "openrouter/some-model",
      "OpenRouter",
      { id: "openrouter", off: false, state: "not-installed", message: null },
      "openrouter",
    );
    expect(text).toContain("OpenRouter is not installed");
    expect(text).not.toContain("Download it in Providers");
  });

  it("still names the model that was refused", () => {
    const text = providerNotReadyText(
      "custom:dani-free:dani-free-auto",
      "Dani",
      { id: "dani", off: false, state: "not-installed", message: null },
      "dani",
    );
    expect(text).toContain("custom:dani-free:dani-free-auto");
  });
});
