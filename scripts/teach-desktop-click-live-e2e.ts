/**
 * The click proof: a click made with a real mouse gesture is recorded by the input tap, then replayed through the
 * real driver onto a fresh window that sits at a DIFFERENT place on screen. If the click still lands on the same
 * control, the recorded coordinates are in the space the replay clicks in.
 *
 *   DISPLAY=:99 CUA_DRIVER=/tmp/cuadl/cua-driver bun scripts/teach-desktop-click-live-e2e.ts
 */
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import type { TeachStep, TeachTrace } from "@openbot/contracts/ipc";
import { InputTapSteps, parseInputTapLine } from "../src/backend/input-tap-parser";
import { desktopReplayExecutor } from "../src/backend/teach-desktop-executor";
import { type DriverCall, driverReplayPort } from "../src/backend/teach-desktop-port";
import { replayTrace } from "../src/backend/teach-replay";

const DRIVER = process.env.CUA_DRIVER ?? "/tmp/cuadl/cua-driver";
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const xdo = (args: string[]) => spawnSync("xdotool", args, { encoding: "utf8" }).stdout.trim();

function info(title: string): ChildProcessWithoutNullStreams {
  return spawn("zenity", ["--info", `--title=${title}`, "--text=click OK"], { stdio: ["pipe", "pipe", "pipe"] });
}
async function waitWindow(title: string, ms = 15000): Promise<number | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const found = xdo(["search", "--onlyvisible", "--name", title]).split("\n").filter(Boolean);
    if (found.length > 0) return Number(found[0]);
    await sleep(250);
  }
  return null;
}
function geometry(window: number): { x: number; y: number; w: number; h: number } {
  const out = xdo(["getwindowgeometry", "--shell", String(window)]);
  const num = (key: string) => Number(new RegExp(`${key}=(-?\\d+)`).exec(out)?.[1] ?? 0);
  return { x: num("X"), y: num("Y"), w: num("WIDTH"), h: num("HEIGHT") };
}

function driverClient(binary: string) {
  const child = spawn(binary, ["mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "";
  let id = 0;
  const waiting = new Map<number, (value: unknown) => void>();
  child.stdout.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    let index = buffer.indexOf("\n");
    while (index >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      index = buffer.indexOf("\n");
      try {
        const message = JSON.parse(line) as { id?: number; result?: unknown; error?: unknown };
        if (message.id !== undefined && waiting.has(message.id)) {
          const resolve = waiting.get(message.id) as (value: unknown) => void;
          waiting.delete(message.id);
          resolve(message.error ? null : message.result);
        }
      } catch {
        // not a JSON-RPC line
      }
    }
  });
  const request = (method: string, params: unknown): Promise<unknown> =>
    new Promise((resolve) => {
      id += 1;
      const timer = setTimeout(() => resolve(null), 60000);
      waiting.set(id, (value) => {
        clearTimeout(timer);
        resolve(value);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  return { child, request };
}

async function main(): Promise<void> {
  if (!process.env.DISPLAY) throw new Error("DISPLAY is not set");
  const { child: driver, request } = driverClient(DRIVER);
  const call: DriverCall = async (tool, args) => {
    const result = await request("tools/call", { name: tool, arguments: args });
    return result === null ? null : { ok: true, result };
  };
  try {
    await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "click-e2e", version: "0" } });
    driver.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })}\n`);

    // ---- record a real click on the OK button, through the tap
    const recordTitle = "ClickE2E-Record";
    const recordApp = info(recordTitle);
    let recordClosed = false;
    recordApp.on("exit", () => {
      recordClosed = true;
    });
    const recordWindow = await waitWindow(recordTitle);
    check(recordWindow !== null, "record window opened");
    if (recordWindow === null) throw new Error("no record window");
    xdo(["windowactivate", "--sync", String(recordWindow)]);
    await sleep(400);
    const tap = spawn("python3", ["dani_input_tap.py"], { cwd: join(process.cwd(), "native/input-tap-linux"), stdio: ["pipe", "pipe", "pipe"] });
    const steps: TeachStep[] = [];
    const builder = new InputTapSteps();
    let pending = "";
    let raw = "";
    tap.stdout.on("data", (chunk: Buffer) => {
      pending += chunk.toString();
      let index = pending.indexOf("\n");
      while (index >= 0) {
        const line = pending.slice(0, index).trim();
        pending = pending.slice(index + 1);
        index = pending.indexOf("\n");
        if (!line) continue;
        raw += `${line}\n`;
        const event = parseInputTapLine(line);
        if (!event) continue;
        for (const step of builder.push(event, Date.now())) steps.push({ ...step, index: steps.length, at: Date.now() });
      }
    });
    await sleep(2200);
    const box = geometry(recordWindow);
    // The driver reports the control in two spaces: `frame` in screen pixels, and `screenshot_frame` in the
    // window-local pixels replay clicks in. The gesture is aimed with the screen one, because that is where a real
    // pointer lives; the local one is what the recording has to reproduce.
    const port0 = driverReplayPort(call);
    const found0 = await port0.findWindow("Zenity", recordTitle);
    const state = await call("get_window_state", {
      pid: Number(found0?.id.split(":")[0]),
      window_id: Number(found0?.id.split(":")[1]),
      tree_format: "elements",
    });
    interface Frame {
      x: number;
      y: number;
      w: number;
      h: number;
    }
    const rows =
      (state?.result as { structuredContent?: { elements?: Array<{ label?: string; frame?: Frame; screenshot_frame?: Frame }> } })
        ?.structuredContent?.elements ?? [];
    const button = rows.find((row) => row.label === "OK" && row.frame && row.screenshot_frame);
    check(button !== undefined, "the driver reported the OK button's position");
    const aim = button?.frame;
    const local = button?.screenshot_frame;
    const clickX = Math.round((aim?.x ?? 0) + (aim?.w ?? 0) / 2);
    const clickY = Math.round((aim?.y ?? 0) + (aim?.h ?? 0) / 2);
    console.log(`aiming at screen ${clickX},${clickY}, the driver's frame for the button; window client at ${box.x},${box.y}`);
    xdo(["mousemove", String(clickX), String(clickY), "click", "1"]);
    await sleep(1200);
    tap.kill("SIGTERM");
    await sleep(300);
    console.log(`tap lines: ${JSON.stringify(raw.trim().split("\n"))}`);
    const clickStep = steps.find((step) => step.action === "click");
    check(clickStep !== undefined, "the tap recorded a click");
    check(recordClosed, "the recorded click closed the window");
    if (!clickStep) throw new Error("no click step");
    const taughtX = Number(clickStep.target?.x);
    const taughtY = Number(clickStep.target?.y);
    const wantX = Math.round((local?.x ?? 0) + (local?.w ?? 0) / 2);
    const wantY = Math.round((local?.y ?? 0) + (local?.h ?? 0) / 2);
    // The direct assertion: the point the tap stored is the driver's own window-local point for that button. A tap
    // that subtracts the client corner instead of the frame corner misses this by the title bar, and then a replay
    // clicks whatever sits there.
    check(
      Math.abs(taughtX - wantX) <= 2 && Math.abs(taughtY - wantY) <= 2,
      `the recorded point is in the space replay clicks in (recorded ${taughtX},${taughtY}; the driver's window-local ${wantX},${wantY})`,
    );
    check(taughtX < box.w && taughtY < box.h, `the recorded point is window-local (${taughtX},${taughtY})`);

    // ---- replay that click onto a fresh window somewhere else on screen
    const replayTitle = "ClickE2E-Replay";
    const replayApp = info(replayTitle);
    let replayClosed = false;
    replayApp.on("exit", () => {
      replayClosed = true;
    });
    const replayWindow = await waitWindow(replayTitle);
    check(replayWindow !== null, "replay window opened");
    if (replayWindow === null) throw new Error("no replay window");
    xdo(["windowmove", String(replayWindow), "120", "90"]);
    await sleep(600);
    const moved = geometry(replayWindow);
    console.log(`replay window moved to ${moved.x},${moved.y}`);
    check(Math.abs(moved.x - box.x) > 40 || Math.abs(moved.y - box.y) > 40, "the replay window sits somewhere else on screen");

    // The recorded click also carries the accessible label the tap read, and replay would find the control by that
    // label instead of by the recorded pixels. This test replays the pixel path on purpose, so the step goes in as
    // the point alone, onto the window that is now open.
    const taughtStep: TeachStep = { ...clickStep, window: replayTitle, target: { x: taughtX, y: taughtY } };
    const trace: TeachTrace = { id: "click-live", name: "click OK", app: "Zenity", status: "ready", startedAt: Date.now(), steps: [taughtStep] };
    const result = await replayTrace(trace, desktopReplayExecutor(driverReplayPort(call)), {});
    console.log(`replay: ${JSON.stringify(result)}`);
    check(result.status === "completed", "the replay completed");
    await sleep(1200);
    check(replayClosed, "the replayed click closed the moved window, so it landed on the same control");
  } finally {
    driver.kill("SIGTERM");
  }
  console.log(failures.length === 0 ? "RESULT pass" : `RESULT fail ${failures.join("; ")}`);
  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.log(`RESULT fail threw ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
