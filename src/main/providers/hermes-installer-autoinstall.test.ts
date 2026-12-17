import { describe, expect, it } from "vitest";
import { shouldAutoInstallAgent } from "./hermes-installer";

const base = {
  supported: true,
  stopping: false,
  cliOverride: false,
  providerState: "not-installed",
  attempted: false,
  running: false,
};

describe("shouldAutoInstallAgent", () => {
  it("installs the moment the agent is known to be missing", () => {
    expect(shouldAutoInstallAgent(base)).toBe(true);
  });
  it("stays quiet once the agent is ready or the platform cannot run it", () => {
    expect(shouldAutoInstallAgent({ ...base, providerState: "ready" })).toBe(false);
    expect(shouldAutoInstallAgent({ ...base, supported: false })).toBe(false);
  });
  it("never fights a running install, a stopped installer or a configured CLI", () => {
    expect(shouldAutoInstallAgent({ ...base, running: true })).toBe(false);
    expect(shouldAutoInstallAgent({ ...base, stopping: true })).toBe(false);
    expect(shouldAutoInstallAgent({ ...base, cliOverride: true })).toBe(false);
  });
  it("tries once per run, so a failing install cannot become a download loop", () => {
    expect(shouldAutoInstallAgent({ ...base, attempted: true })).toBe(false);
  });
});
