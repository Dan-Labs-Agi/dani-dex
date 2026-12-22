import { describe, expect, it } from "vitest";
import {
  BROKER_TOOL_PATTERN,
  briefContext,
  hookSource,
  ledgerTotals,
  lockConfig,
  OPERATOR_MODEL,
  sessionSpend,
  toolsLocked,
} from "./operator-run";

describe("operator lock", () => {
  it("turns off every built-in toolset, the tool_search bridge and lazy installs, and fails closed", () => {
    const config = lockConfig(OPERATOR_MODEL, '"/venv/bin/python" -I "/op/hooks/broker-only.py"');
    expect(config.platform_toolsets).toEqual({ acp: [] });
    expect(config.tools).toEqual({ tool_search: { enabled: "off" } });
    expect(config.security).toEqual({ allow_lazy_installs: false });
    expect(config.hooks).toEqual({
      pre_tool_call: [{ command: '"/venv/bin/python" -I "/op/hooks/broker-only.py"', timeout: 10, fail_closed: true }],
    });
    expect(config.model).toEqual({ default: "claude-sonnet-5-5", provider: "anthropic" });
    expect(config).not.toHaveProperty("custom_providers");
  });

  it("lets only the broker tools of an ACP-renamed broker server through the hook", () => {
    const allowed = new RegExp(`^${BROKER_TOOL_PATTERN}$`, "u");
    expect(allowed.test("mcp__editor_broker_26486d13__send_message")).toBe(true);
    expect(allowed.test("mcp__editor_broker_26486d13__list_notes")).toBe(true);
    for (const name of [
      "terminal",
      "mcp__editor_broker_26486d13__send_messages",
      "mcp__editor_openbot_26486d13__send_message",
      "mcp__editor_broker_XYZ__notify",
      "xmcp__editor_broker_26486d13__notify",
    ])
      expect(allowed.test(name), name).toBe(false);
    expect(hookSource("/op/hooks/broker-only.log")).toContain(
      `re.fullmatch(${JSON.stringify(BROKER_TOOL_PATTERN)}, name)`,
    );
  });

  it("accepts a /tools answer only when it shows the broker's toolset alone", () => {
    expect(toolsLocked("Enabled toolsets: mcp-editor_broker_58e27b08\n")).toBe(true);
    expect(toolsLocked("")).toBe(false);
    expect(toolsLocked("Enabled toolsets: mcp-editor_broker_58e27b08, mcp-editor_openbot_1a2b3c4d")).toBe(false);
    expect(toolsLocked("Available tools (18):\n  terminal: process_manage, terminal")).toBe(false);
  });
});

describe("operator spend", () => {
  it("counts a run at its settled cost, or at its reservation when it never settled", () => {
    const line = (ts: number, kind: string, run: string, usd: number) => JSON.stringify({ ts, kind, run, usd });
    const text = [
      line(100, "settle", "history-before-ledger", 1.5),
      line(200, "reserve", "a", 2),
      line(210, "settle", "a", 0.04),
      line(300, "reserve", "crashed", 2),
    ].join("\n");
    const totals = ledgerTotals(text, 150);
    expect(totals.total).toBeCloseTo(3.54);
    expect(totals.today).toBeCloseTo(2.04);
  });

  it("refuses an unreadable ledger instead of guessing", () => {
    expect(() => ledgerTotals('{"ts":1,"kind":"settle","run":"a","usd":1}\nnot json', 0)).toThrow(/line 2/u);
    expect(() => ledgerTotals('{"ts":1,"kind":"settle","run":"a"}', 0)).toThrow(/line 1/u);
  });

  it("prices a session at the larger of Hermes's estimate and its tokens at list price", () => {
    const spend = sessionSpend([
      {
        session_id: "s",
        estimated_cost_usd: 0,
        input_tokens: 1000,
        output_tokens: 100,
        cache_write_tokens: 0,
        cache_read_tokens: 0,
      },
      {
        session_id: "s",
        estimated_cost_usd: 0.5,
        input_tokens: 10,
        output_tokens: 0,
        cache_write_tokens: 0,
        cache_read_tokens: 0,
      },
    ]);
    expect(spend.get("s")).toBeCloseTo(0.003 + 0.5);
  });
});

describe("operator prompt", () => {
  it("lists only the actionable goals and leaves waiting ones alone", () => {
    const text = briefContext(
      {
        stopped: null,
        actionable: [1],
        open_goals: [
          { id: 1, text: "Email me the summary.", owner_said: "Use Friday." },
          { id: 2, text: "Ask Ravi about the venue.", waiting_on: true },
        ],
        accounts: [
          { alias: "gmail-1", toolkit: "gmail", allowed_recipients: [] },
          {
            alias: "slack-1",
            toolkit: "slack",
            allowed_recipients: ["C1", "C2"],
            recipient_names: { C1: "#dani-test" },
          },
        ],
      },
      new Date(0),
    );
    expect(text).toContain("- goal_id 1: Email me the summary.");
    expect(text).toContain("The owner answered your question about it: Use Friday.");
    expect(text).not.toContain("goal_id 2: Ask Ravi");
    expect(text).toContain("Waiting on the owner, leave alone: goal_id 2.");
    expect(text).toContain("- gmail-1 (gmail): nobody yet");
    expect(text).toContain("- slack-1 (slack): C1 (#dani-test), C2");
  });
});
