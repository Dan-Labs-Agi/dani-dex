import { describe, expect, it } from "vitest";
import { cleanedRequest } from "./cua-driver-action-tap";

const call = (name: string, args: unknown) => JSON.stringify({ method: "call", name, args });

describe("cleanedRequest", () => {
  it("drops a blank screenshot_out_file from get_window_state", () => {
    const out = JSON.parse(cleanedRequest(call("get_window_state", { window_id: 1, screenshot_out_file: "" })));
    expect(out.args).toEqual({ window_id: 1 });
  });
  it("keeps a real path", () => {
    const line = call("get_window_state", { window_id: 1, screenshot_out_file: "/tmp/a.png" });
    expect(cleanedRequest(line)).toBe(line);
  });
  it("cleans observe and both step shapes in run_steps", () => {
    const line = call("run_steps", {
      observe: { screenshot_out_file: "" },
      steps: [
        { tool: "get_window_state", args: { screenshot_out_file: "" } },
        { get_window_state: { screenshot_out_file: "" } },
        { tool: "click", args: { x: 1 } },
      ],
    });
    const out = JSON.parse(cleanedRequest(line));
    expect(out.args.observe).toEqual({});
    expect(out.args.steps[0].args).toEqual({});
    expect(out.args.steps[1].get_window_state).toEqual({});
    expect(out.args.steps[2]).toEqual({ tool: "click", args: { x: 1 } });
  });
  it("passes unparseable lines through unchanged", () => {
    expect(cleanedRequest('{"screenshot_out_file":"" nope')).toBe('{"screenshot_out_file":"" nope');
  });
});
