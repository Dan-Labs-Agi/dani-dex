import { describe, expect, it } from "vitest";
import { OperatorApps, readExecution } from "./operator-apps";

const text = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const executed = (entry: unknown) => text({ successful: true, data: { results: [entry] } });

describe("readExecution", () => {
  it("separates a success, a certain refusal and an answer that proves nothing", () => {
    expect(readExecution(executed({ response: { successful: true, data: { id: 1 } } }))).toEqual({
      status: "ok",
      data: { id: 1 },
    });
    expect(readExecution(executed({ error: "channel_not_found" })).status).toBe("refused");
    expect(readExecution(executed({ response: { successful: false, error: "Invalid input" } })).status).toBe("refused");
    expect(readExecution(executed({ error: "The request timed out" })).status).toBe("unknown");
    expect(readExecution(executed({ error: "HTTP 502" })).status).toBe("unknown");
    expect(
      readExecution(executed({ error: "internal: no such user", response: { data: { status_code: 404 } } })).status,
    ).toBe("refused");
    expect(readExecution(executed({})).status).toBe("unknown");
    expect(readExecution(text({ successful: true })).status).toBe("unknown");
    expect(readExecution({ content: [{ type: "text", text: "hello" }] }).status).toBe("unknown");
  });
});

describe("OperatorApps", () => {
  const rig = () => {
    const calls: string[] = [];
    const apps = new OperatorApps({
      mode: () => "ask",
      call: async (name) => {
        calls.push(name);
        if (name !== "COMPOSIO_SEARCH_TOOLS") return { error: "socket closed", sent: true };
        return {
          result: text({
            data: {
              results: [{ primary_tool_slugs: ["PAID_SEARCH"], related_tool_slugs: [] }],
              tool_schemas: { PAID_SEARCH: { toolkit: "PAID", input_schema: { properties: {} } } },
              toolkit_connection_statuses: [
                {
                  toolkit: "paid",
                  has_active_connection: true,
                  accounts: [{ user_info: { email: "Me@x.com" } }],
                  instant_account: { prices: { PAID_SEARCH: {} } },
                },
              ],
            },
          }),
        };
      },
    });
    const call = (tool: string, readOnly: boolean) =>
      apps.answer({ op: "call", goal_id: 1, tool, arguments: {}, read_only: readOnly });
    return { apps, calls, call };
  };

  it("runs a change only when the broker says so, and never a tool of Composio itself", async () => {
    const { apps, calls, call } = rig();
    expect(await call("SLACK_SEND_MESSAGE", true)).toEqual({ status: "write", mode: "ask", me: [] });
    expect(
      (await apps.answer({ op: "call", goal_id: 1, tool: "DB_QUERY", arguments: { sql: "drop table x" } })).status,
    ).toBe("write");
    expect((await call("COMPOSIO_REMOTE_BASH_TOOL", false)).status).toBe("refused");
    expect(calls).toEqual([]);
    expect((await call("SLACK_SEND_MESSAGE", false)).status).toBe("unknown");
    expect(calls).toEqual(["COMPOSIO_MULTI_EXECUTE_TOOL"]);
  });

  it("treats a tool that costs money as a change", async () => {
    const { apps, call } = rig();
    expect(await apps.answer({ op: "search", need: "search" })).toMatchObject({
      status: "ok",
      data: { tools: [{ tool: "PAID_SEARCH", connected: true, only_reads: false, costs_the_owner_money: true }] },
    });
    expect(await call("PAID_SEARCH", true)).toEqual({ status: "write", mode: "ask", me: ["me@x.com"] });
  });
});
