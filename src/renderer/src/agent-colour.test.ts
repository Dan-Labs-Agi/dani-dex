import { avatarHeadColor } from "@openbot/brand/bloub-avatar";
import { describe, expect, it } from "vitest";
import { agentTargetHue, hexHue } from "../../../packages/ui/src/features/agents/agent-colour";

describe("agent colour", () => {
  it("shows the same colour as the phone for the same agent", () => {
    for (const seed of ["dani", "researcher-1", "roaster", "a1b2c3"]) {
      expect(agentTargetHue(seed, null, null)).toBe(hexHue(avatarHeadColor(seed, null, null)));
      expect(agentTargetHue(seed, 215, null)).toBe(hexHue(avatarHeadColor(seed, 215, null)) );
      expect(agentTargetHue(seed, null, "#ff0000")).toBe(hexHue(avatarHeadColor(seed, null, "#ff0000")));
    }
  });
});
