// @vitest-environment node

import { describe, expect, it } from "vitest";
import { isUnusableProviderCli } from "./unusable-provider-cli";

describe("a provider CLI that cannot be used", () => {
  it("recognises a CLI that advertises no models", () => {
    // Measured on a clean machine: kilo 7.9.0 started, wrote output, then advertised zero models.
    expect(
      isUnusableProviderCli(
        new Error("ACP CLI did not advertise any ACP models. dani-dex will not guess a fallback model."),
      ),
    ).toBe(true);
  });

  it("recognises a CLI whose own state was written by a newer version", () => {
    // Measured on the same machine: the system opencode was older than its database.
    expect(
      isUnusableProviderCli(
        new Error(
          "OpenCode could not open its database because a newer OpenCode version changed it. Update OpenCode to version 2 or later, then try again.",
        ),
      ),
    ).toBe(true);
  });

  it("does not swallow a real failure", () => {
    expect(isUnusableProviderCli(new Error("spawn ENOENT"))).toBe(false);
    expect(isUnusableProviderCli(new Error("The provider timed out."))).toBe(false);
  });
});
