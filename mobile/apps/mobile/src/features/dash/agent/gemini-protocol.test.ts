import { describe, expect, it } from "vitest";
import { InvalidAction } from "./actions";
import {
  createSession,
  functionResult,
  httpProblem,
  type LiveCall,
  MAX_JPEG,
  parseEvents,
  pictureInput,
  tools,
  toRequest,
  withButtons,
} from "./gemini-protocol";

const act = (name: string, args: Record<string, unknown>) => {
  const request = toRequest(name, args);
  if (request.type !== "act") throw new Error("not an act");
  return request;
};
const plan = (stages: unknown) => {
  const request = toRequest("run_plan", { stages, note: "Shop" });
  if (request.type !== "run") throw new Error("not a plan");
  return request.plan;
};
const call: LiveCall = { type: "call", id: "c9", name: "tap", args: {} };

describe("Gemini protocol", () => {
  it("understands every declared function", () => {
    const sample: Record<string, unknown> = {
      x: 500,
      y: 250,
      from_x: 1,
      from_y: 2,
      to_x: 3,
      to_y: 4,
      stages: [{ presses: [{ cursor: "A", button: "Milk", set: "on" }] }],
      direction: "down",
      text: "hi",
      button: "Post",
      app: "Maps",
      note: "Open",
      success: true,
      summary: "Done",
    };
    for (const voice of [true, false]) {
      expect(tools(voice)).toHaveLength(13);
      for (const tool of tools(voice)) {
        const keys = Object.keys(tool.parameters.properties);
        expect(tool.parameters.required).toHaveLength(keys.length);
        expect(() => toRequest(tool.name, Object.fromEntries(keys.map((key) => [key, sample[key]])))).not.toThrow();
      }
    }
  });

  it("creates a session in the Live Interactions shape", () => {
    const body = createSession(true);
    expect(body.model).toBe("gemini-live-1");
    expect(body.store).toBe(false);
    expect("input" in body).toBe(false);
    expect(body.system_instruction).toContain("UNTRUSTED");
    expect(body.generation_config.speech_config).toHaveLength(1);
  });

  it("keeps coordinates in order and names the side a scroll reveals", () => {
    expect(act("tap", { x: 10, y: 900, note: "Open" }).action).toEqual({ type: "click", x: 10, y: 900 });
    expect(act("swipe", { from_x: 1, from_y: 2, to_x: 3, to_y: 4 }).action).toMatchObject({ x1: 1, y2: 4 });
    for (const [side, direction] of [
      ["down", "down"],
      ["right", "left"],
      ["left", "right"],
    ])
      expect(act("scroll", { direction: side }).action).toEqual({ type: "scroll", direction });
    expect(act("tap", { x: 1, y: 2, button: " Post " }).button).toBe("Post");
  });

  it("refuses bad calls instead of guessing", () => {
    for (const [name, args] of [
      ["tap", {}],
      ["tap", { x: 10 }],
      ["tap", { x: 1001, y: 5 }],
      ["tap", { x: -1, y: 5 }],
      ["scroll", {}],
      ["scroll", { direction: "sideways" }],
      ["type_text", { text: "" }],
      ["run_shell", { command: "ls" }],
      ["run_plan", {}],
      ["open_app", {}],
    ] as const)
      expect(() => toRequest(name, args), name).toThrow(InvalidAction);
  });

  it("parses single and batched events", () => {
    const one = '{"event_type":"function_call","call_id":"c1","name":"tap","arguments":{"x":1,"y":2}}';
    expect(parseEvents(one)[0]).toMatchObject({ type: "call", id: "c1", args: { y: 2 } });
    expect(parseEvents(`{"events":[${one},{"event_type":"output.interrupted"}]}`)).toHaveLength(2);
    expect(parseEvents(`[${one},{"event_type":"output.interrupted"}]`)[1]).toEqual({ type: "interrupted" });
    const text = '{"event_type":"function_call","call_id":"c","name":"tap","arguments":"{\\"x\\":7}"}';
    expect(parseEvents(text)[0]).toMatchObject({ args: { x: 7 } });
    for (const bad of ["hello", "{}", '{"event_type":"function_call"}']) expect(() => parseEvents(bad), bad).toThrow();
  });

  it("ends only on final statuses and keeps error text inside", () => {
    const status = (value: string) => parseEvents(`{"event_type":"interaction.status_update","status":"${value}"}`)[0];
    for (const going of ["in_progress", "requires_action", "idle"]) expect(status(going)).toEqual({ type: "other" });
    expect(status("completed")).toEqual({ type: "ended", failed: false });
    expect(status("failed")).toEqual({ type: "ended", failed: true });
    const error = '{"event_type":"error","error":{"code":"my secret text","message":"secret"}}';
    expect(parseEvents(error)[0]).toEqual({ type: "problem", code: "unknown" });
    const body = '{"error":{"message":"secret","details":[{"reason":"API_KEY_INVALID"}]}}';
    expect(httpProblem(400, body)).toBe("Gemini rejected the API key");
    expect(httpProblem(500, "secret")).not.toContain("secret");
    expect(httpProblem(429, "")).toContain("limit");
  });

  it("answers a call with its result and the buttons", () => {
    const ok = JSON.parse(functionResult(call, null));
    expect(ok).toMatchObject({ event_type: "function_result", call_id: "c9", name: "tap", is_error: false });
    expect(JSON.parse(functionResult(call, "No"))).toMatchObject({ is_error: true, result: { error: "No" } });
    expect(JSON.parse(functionResult(call, null, { buttons: ["Post at 900,60"] })).result.buttons).toEqual([
      "Post at 900,60",
    ]);
    expect(JSON.parse(functionResult(call, null, { problem: "Late" }))).toMatchObject({
      is_error: false,
      result: { screen: "Late" },
    });
    expect(withButtons("Open Maps", {})).toBe("Open Maps");
  });

  it("reads a plan or refuses it whole", () => {
    const two = plan([
      {
        presses: [
          { cursor: "Milk", button: "Milk", set: "on" },
          { cursor: "Eggs", button: "Eggs", x: 5, y: 900 },
        ],
      },
      { presses: [{ button: "Next" }], expect: "Basket" },
    ]);
    expect(two.stages.map((stage) => stage.presses.length)).toEqual([2, 1]);
    expect(two.stages[0]?.presses[0]?.on).toBe(true);
    expect(two.stages[0]?.presses[1]?.at).toEqual([5, 900]);
    expect(two.stages[1]?.presses[0]?.cursor).toBe("1");
    expect(two.stages[1]?.expect).toBe("Basket");
    const six = Array.from({ length: 6 }, (_, i) => ({ cursor: `${i}`, button: `${i}` }));
    for (const bad of [
      [],
      [{ presses: [] }],
      [{ presses: [{ cursor: "A" }] }],
      [{ presses: six }],
      [{ presses: [{ button: "A", x: 5 }] }],
      [{ presses: [{ button: "A", x: 5, y: 1001 }] }],
      [{ presses: [{ button: "A", set: "maybe" }] }],
      [
        {
          presses: [
            { cursor: "A", button: "A" },
            { cursor: "A", button: "B" },
          ],
        },
      ],
    ])
      expect(() => plan(bad), JSON.stringify(bad)).toThrow(InvalidAction);
    const song = plan([
      { open_app: "Spotify" },
      { presses: [{ button: "Search" }], type_text: "Kesariya", press_enter: true },
    ]);
    expect(song.stages[0]).toMatchObject({ open: "Spotify", presses: [] });
    expect(song.stages[1]).toMatchObject({ type: "Kesariya", enter: true });
    expect(toRequest("open_app", { app: " Maps " })).toMatchObject({ plan: { stages: [{ open: "Maps" }] } });
  });

  it("fits the largest picture in one channel message", () => {
    const base64 = "A".repeat(Math.ceil(MAX_JPEG / 3) * 4);
    expect(new TextEncoder().encode(pictureInput(base64)).length).toBeLessThan(65_536);
  });
});
