// @vitest-environment node

import { endpointNeedsApiKey } from "@dani-dex/ui/features/provider-updates/provider-update";
import { describe, expect, it } from "vitest";

describe("whether an endpoint needs an API key", () => {
  it("says no for a server on this computer", () => {
    // A local Ollama was told to "add a key with Edit endpoints". It has no key and needs none.
    for (const url of [
      "http://127.0.0.1:11434/v1",
      "http://localhost:11434/v1",
      "http://[::1]:8080/v1",
      "http://mybox:11434/v1",
    ])
      expect(endpointNeedsApiKey(url)).toBe(false);
  });

  it("says yes for a service somewhere else", () => {
    for (const url of ["https://api.example.com/v1", "https://openrouter.ai/api/v1"])
      expect(endpointNeedsApiKey(url)).toBe(true);
  });
});
