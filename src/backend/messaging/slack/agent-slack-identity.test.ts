import {
  agentSlackIdentity,
  relayBotRow,
  slackBotAvatarHue,
  slackBotKey,
  slackBotName,
  slackIdentityProblems,
  slackSessionKey,
} from "@dani-dex/contracts/agent-slack-identity";
import { describe, expect, it } from "vitest";

describe("agent slack identity", () => {
  it("keeps the app name exactly", () => {
    expect(agentSlackIdentity({ id: "agent-1", name: "  Grant   Scout " }).name).toBe("Grant Scout");
    expect(() => slackBotName("   ")).toThrow();
    expect(() => slackBotName("x".repeat(36))).toThrow();
  });
  it("makes a unique lowercase key", () => {
    expect(slackBotKey({ id: "agent-1", name: "Grant Scout" })).toBe("grant-scout");
    expect(slackBotKey({ id: "agent-9abcde", name: "Grant Scout" }, ["grant-scout"])).toBe("grant-scout-abcde");
    expect(slackBotKey({ id: "agent-9abcde", name: "123" })).toMatch(/^[a-z][a-z0-9-]{1,30}$/u);
  });
  it("never gives a bot the purple or crown hues", () => {
    for (const hue of [245, 280, 320]) expect([0, 30, 55, 100, 150, 185, 215]).toContain(slackBotAvatarHue(hue));
    expect(slackBotAvatarHue(215)).toBe(215);
    expect(slackBotAvatarHue(350)).toBe(0);
  });
  it("builds the relay row with vault names only", () => {
    const row = agentSlackIdentity({ id: "agent-1", name: "Grant Scout", title: "Finds grants" }, { route: "two" });
    expect(row.vault).toEqual({ bot: "SLACK_GRANT_SCOUT_BOT_TOKEN", app: "SLACK_GRANT_SCOUT_APP_TOKEN" });
    expect(relayBotRow(row)).toMatchObject({ agent: "grant-scout", name: "Grant Scout", route: "two", app_id: null });
    expect(slackSessionKey(row, "C1", "t1")).toBe("grant-scout:C1:t1");
    expect(slackIdentityProblems(row)).toEqual([]);
  });
  it("flags tokens, bad ids and clashes", () => {
    const row = agentSlackIdentity({ id: "agent-1", name: "Grant Scout" });
    expect(slackIdentityProblems({ ...row, appId: "nope" })).toContain("app id looks wrong");
    expect(slackIdentityProblems({ ...row, title: "xoxb-123" })).toContain("a row must not contain a token");
    const other = agentSlackIdentity({ id: "agent-2", name: "grant scout" });
    expect(slackIdentityProblems(other, [row]).length).toBeGreaterThan(1);
  });
});
