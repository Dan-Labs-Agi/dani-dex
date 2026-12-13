import { describe, expect, it } from "vitest";
import { agentAvatarUrl, parseAgentAvatarUrl } from "./agent-avatar-url";

const version = "6b1f1356-8652-4eb0-9890-839f945040cd";

describe("agent avatar URLs", () => {
  it("round-trips a URL with an encoded agent id", () => {
    const url = agentAvatarUrl("agent/a", version, "image/png");
    expect(parseAgentAvatarUrl(url, "agent/a")).toEqual({ version, mimeType: "image/png" });
    expect(parseAgentAvatarUrl(url, "agent/b")).toBeNull();
  });

  it("rejects unsupported avatar types and invalid versions", () => {
    expect(parseAgentAvatarUrl(agentAvatarUrl("agent-a", version, "image/svg+xml"), "agent-a")).toBeNull();
    expect(parseAgentAvatarUrl(agentAvatarUrl("agent-a", "invalid", "image/png"), "agent-a")).toBeNull();
  });
});
