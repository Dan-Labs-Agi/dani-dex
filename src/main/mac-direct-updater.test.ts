// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createMacDirectUpdater } from "./mac-direct-updater";

const FEED = `version: 0.9.0
files:
  - url: dani-dex-0.9.0-x64.zip
    sha512: AAAA
    size: 10
  - url: dani-dex-0.9.0-arm64.zip
    sha512: BBBB
    size: 10
`;

function updater(currentVersion: string) {
  return createMacDirectUpdater({
    currentVersion,
    bundlePath: "/Applications/dani-dex.app",
    feedBase: "https://example.test/desktop/",
    arch: "x64",
    quit: () => undefined,
    fetchImpl: Object.assign(async () => new Response(FEED, { status: 200 }), { preconnect: () => undefined }),
  });
}

describe("mac direct updater", () => {
  it("hands out a cancellation token when an update is found, so the service can download it", async () => {
    const outcome = await updater("0.8.0").checkForUpdates();
    expect(outcome?.isUpdateAvailable).toBe(true);
    expect(outcome?.cancellationToken?.cancelled).toBe(false);
    outcome?.cancellationToken?.cancel();
    expect(outcome?.cancellationToken?.cancelled).toBe(true);
  });

  it("hands out a token when the app is current", async () => {
    const outcome = await updater("0.9.0").checkForUpdates();
    expect(outcome?.isUpdateAvailable).toBe(false);
    expect(outcome?.cancellationToken).toBeDefined();
  });
});
