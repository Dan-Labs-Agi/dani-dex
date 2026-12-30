import { describe, expect, it } from "vitest";
import { parseAction, summaryOf } from "./action-parser";
import { InvalidAction } from "./actions";

const call = (json: string) => `<think>reasoning</think>\n<summary>Open it.</summary>\n<tool_call>${json}</tool_call>`;

describe("action parser", () => {
  it("parses every action", () => {
    const cases: Array<[string, object]> = [
      ['{"action_type":"click","coordinate":[500,411]}', { type: "click", x: 500, y: 411 }],
      ['{"action_type":"long_press","coordinate":[1,2]}', { type: "longPress", x: 1, y: 2 }],
      ['{"action_type":"double_tap","coordinate":[3,4]}', { type: "doubleTap", x: 3, y: 4 }],
      [
        '{"action_type":"drag","start_coordinate":[200,300],"end_coordinate":[800,700]}',
        { type: "drag", x1: 200, y1: 300, x2: 800, y2: 700 },
      ],
      ['{"action_type":"input_text","text":"Héllo"}', { type: "inputText", text: "Héllo" }],
      ['{"action_type":"scroll","direction":"down"}', { type: "scroll", direction: "down" }],
      ['{"action_type":"navigate_back"}', { type: "back" }],
      ['{"action_type":"navigate_home"}', { type: "home" }],
      ['{"action_type":"keyboard_enter"}', { type: "enter" }],
      ['{"action_type":"wait"}', { type: "wait" }],
      ['{"action_type":"answer","text":"25"}', { type: "answer", text: "25" }],
      ['{"action_type":"status","goal_status":"complete"}', { type: "status", complete: true }],
      ['{"action_type":"status","goal_status":"infeasible"}', { type: "status", complete: false }],
    ];
    for (const [json, action] of cases) expect(parseAction(call(json))).toEqual(action);
  });

  it("reads the summary after thinking and ignores calls inside it", () => {
    expect(summaryOf(call('{"action_type":"wait"}'))).toBe("Open it.");
    expect(summaryOf('<tool_call>{"action_type":"wait"}</tool_call>')).toBe("");
    const raw =
      '<think><tool_call>{"action_type":"navigate_home"}</tool_call></think><tool_call>{"action_type":"wait"}</tool_call>';
    expect(parseAction(raw)).toEqual({ type: "wait" });
  });

  it("rejects malformed output", () => {
    const bad = [
      "no call at all",
      call("not json"),
      call('{"action_type":"teleport"}'),
      call('{"action_type":"click","coordinate":[1001,5]}'),
      call('{"action_type":"click","coordinate":[5]}'),
      call('{"action_type":"input_text","text":""}'),
      call('{"action_type":"scroll","direction":"sideways"}'),
      call('{"action_type":"status","goal_status":"maybe"}'),
      `${call('{"action_type":"wait"}')}<tool_call>{"action_type":"wait"}</tool_call>`,
    ];
    for (const raw of bad) expect(() => parseAction(raw), raw).toThrow(InvalidAction);
  });
});
