import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { InputTapSteps, parseInputTapLine } from "./input-tap-parser";
import { looksSecret } from "./teach-trace-store";

// A fake helper: a node process that prints the same JSON lines the Swift helper prints.
const FAKE_LINES = [
  { t: "ready" },
  {
    t: "click",
    button: "left",
    double: false,
    x: 40,
    y: 80,
    role: "AXTextField",
    label: "Guest name",
    app: "Any PMS",
    window: "Arrivals",
  },
  { t: "text", secure: false },
  { t: "text", secure: false },
  { t: "text", secure: false },
  { t: "key", key: "Tab" },
  {
    t: "click",
    button: "left",
    double: false,
    role: "AXTextField",
    label: "Password",
    app: "Any PMS",
    window: "Arrivals",
  },
  { t: "text", secure: true },
  { t: "text", secure: true },
  { t: "key", key: "Enter" },
  { t: "scroll", dy: -5 },
  { t: "scroll", dy: -7 },
  { t: "click", button: "left", double: true, role: "AXButton", label: "Check in", app: "Any PMS" },
];

function runFakeHelper(): Promise<string[]> {
  const script = `for (const line of ${JSON.stringify(FAKE_LINES.map((line) => JSON.stringify(line)))}) console.log(line); console.log("not json"); console.log('{"t":"nope"}');`;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["-e", script]);
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", () => resolve(out.split("\n").filter(Boolean)));
  });
}

describe("input tap parser", () => {
  it("parses a fake helper's output and drops junk", async () => {
    const events = (await runFakeHelper()).map(parseInputTapLine);
    expect(events).toHaveLength(FAKE_LINES.length + 2);
    expect(events.filter((event) => event !== null)).toHaveLength(FAKE_LINES.length);
    expect(events.at(-1)).toBeNull();
    expect(events.at(-2)).toBeNull();
  });

  it("turns events into one step per action, with typing and scrolling merged", async () => {
    const steps = new InputTapSteps();
    const out: ReturnType<InputTapSteps["push"]> = [];
    let now = 0;
    for (const line of await runFakeHelper()) {
      const event = parseInputTapLine(line);
      if (event) {
        now += 100;
        out.push(...steps.push(event, now));
      }
    }
    out.push(...steps.flush());
    expect(out.map((step) => step.action)).toEqual([
      "click",
      "type",
      "key",
      "click",
      "type",
      "key",
      "scroll",
      "double_click",
    ]);
    expect(out[1]?.target?.label).toBe("Guest name");
    // The secure field is flagged so the store masks it.
    const secureStep = out[4];
    if (!secureStep) throw new Error("Missing secure step");
    expect(looksSecret(secureStep)).toBe(true);
    expect(out[6]?.value).toBe("down");
  });

  it("never carries typed text", () => {
    const steps = new InputTapSteps();
    const result = steps.push({ t: "text", secure: false }, 0);
    expect(JSON.stringify(result)).not.toMatch(/"value":"[^"]/u);
  });
});
