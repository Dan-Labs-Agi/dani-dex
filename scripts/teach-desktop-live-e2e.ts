/**
 * Live end-to-end for the desktop teach path: real input recorded by the input tap, then replayed through the
 * real cua-driver onto a real window. Run with a display and the pinned driver present:
 *
 *   DISPLAY=:99 CUA_DRIVER=/tmp/cuadl/cua-driver bun scripts/teach-desktop-live-e2e.ts
 *
 * The app under test is `zenity --entry`: it prints what the user typed when the entry is submitted, so the
 * replay's success is proved by the app's own output, not by our own bookkeeping.
 */
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TeachStep, TeachTrace } from "@openbot/contracts/ipc";
import { InputTapSteps, parseInputTapLine } from "../src/backend/input-tap-parser";
import { desktopReplayExecutor } from "../src/backend/teach-desktop-executor";
import { type DriverCall, captureWindowFrame, driverReplayPort } from "../src/backend/teach-desktop-port";
import { replayParameters, replayTrace } from "../src/backend/teach-replay";

const DRIVER = process.env.CUA_DRIVER ?? "/tmp/cuadl/cua-driver";
const TYPED = "hello-e2e-7731";
const RECORD_TITLE = "TeachE2E-Record";
const REPLAY_TITLE = "TeachE2E-Replay";
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One MCP stdio call to the driver, answering the same {ok, result} envelope the main process builds. */
function driverClient(binary: string) {
  const child = spawn(binary, ["mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "";
  const waiting = new Map<number, (value: unknown) => void>();
  let nextId = 0;
  child.stdout.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    let index = buffer.indexOf("\n");
    while (index >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      index = buffer.indexOf("\n");
      try {
        const message = JSON.parse(line) as { id?: number; result?: unknown; error?: unknown };
        const resolve = message.id === undefined ? undefined : waiting.get(message.id);
        if (resolve && message.id !== undefined) {
          waiting.delete(message.id);
          resolve(message.error ? null : message.result);
        }
      } catch {
        // not a JSON-RPC line
      }
    }
  });
  const send = (method: string, params: unknown): number => {
    nextId += 1;
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: nextId, method, params })}\n`);
    return nextId;
  };
  const request = (method: string, params: unknown, timeoutMs = 60_000): Promise<unknown> =>
    new Promise((resolve) => {
      const id = send(method, params);
      const timer = setTimeout(() => {
        waiting.delete(id);
        resolve(null);
      }, timeoutMs);
      waiting.set(id, (value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });
  return { child, request };
}

function xdo(args: string[]): string {
  const out = spawnSync("xdotool", args, { encoding: "utf8" });
  return out.stdout.trim();
}

function launchEntry(title: string): ChildProcessWithoutNullStreams {
  return spawn("zenity", ["--entry", `--title=${title}`, "--text=type here"], { stdio: ["pipe", "pipe", "pipe"] });
}

async function waitWindow(title: string, timeoutMs = 20_000): Promise<number | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = xdo(["search", "--onlyvisible", "--name", title]).split("\n").filter(Boolean);
    if (found.length > 0) return Number(found[0]);
    await sleep(250);
  }
  return null;
}

async function main(): Promise<void> {
  if (!process.env.DISPLAY) throw new Error("DISPLAY is not set: start Xvfb and a window manager first");
  const scratch = await mkdtemp(join(tmpdir(), "teach-live-"));
  const { child: driver, request } = driverClient(DRIVER);
  const call: DriverCall = async (tool, args) => {
    const result = await request("tools/call", { name: tool, arguments: args });
    return result === null ? null : { ok: true, result };
  };
  try {
    await request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "teach-live-e2e", version: "0" },
    });
    driver.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })}\n`);

    // ---- record: the real tap watches real X input while a real user gesture happens.
    const recordApp = launchEntry(RECORD_TITLE);
    let recorded = "";
    recordApp.stdout.on("data", (chunk: Buffer) => {
      recorded += chunk.toString();
    });
    const recordWindow = await waitWindow(RECORD_TITLE);
    check(recordWindow !== null, "record window opened");
    if (recordWindow === null) throw new Error("no record window");

    const tap = spawn("python3", ["dani_input_tap.py"], {
      cwd: join(process.cwd(), "native/input-tap-linux"),
      stdio: ["pipe", "pipe", "pipe"],
    });
    const steps: TeachStep[] = [];
    const builder = new InputTapSteps();
    let tapError = "";
    let lineCount = 0;
    let lastEvent = Date.now();
    let pending = "";
    tap.stdout.on("data", (chunk: Buffer) => {
      pending += chunk.toString();
      let index = pending.indexOf("\n");
      while (index >= 0) {
        const line = pending.slice(0, index).trim();
        pending = pending.slice(index + 1);
        index = pending.indexOf("\n");
        if (!line) continue;
        lineCount += 1;
        const event = parseInputTapLine(line);
        if (!event) continue;
        lastEvent = Date.now();
        for (const step of builder.push(event, Date.now())) {
          steps.push({ ...step, index: steps.length, at: Date.now() });
        }
      }
    });
    tap.stderr.on("data", (chunk: Buffer) => {
      tapError += chunk.toString();
    });
    await sleep(2500);
    check(lineCount > 0, `the tap produced lines (${lineCount})`);

    // The user's gesture, delivered as real X input so the tap sees it.
    xdo(["windowactivate", "--sync", String(recordWindow)]);
    await sleep(400);
    // The entry is focused when the dialog opens, so the gesture is typing and submitting: no click to misfire.
    xdo(["type", "--delay", "40", TYPED]);
    await sleep(600);
    xdo(["key", "Return"]);
    await sleep(1500);
    tap.kill("SIGTERM");
    await sleep(300);
    if (tapError.trim()) console.log(`tap stderr: ${tapError.trim().split("\n").slice(-3).join(" | ")}`);
    const recordedTrace: TeachTrace = {
      id: "live-e2e",
      name: "type and submit an entry",
      app: "Zenity",
      status: "ready",
      startedAt: Date.now() - 60_000,
      stoppedAt: Date.now(),
      steps,
    };
    console.log(`recorded steps: ${steps.map((step) => `${step.action}${step.target?.label ? `(${step.target.label})` : ""}`).join(", ") || "none"}`);
    console.log(`recorded: ${JSON.stringify(steps.map((step) => ({ action: step.action, target: step.target, value: step.value, app: step.app, window: step.window })))}`);
    check(steps.some((step) => step.action === "type"), "the tap recorded typing");
    check(recorded.trim() === TYPED, `the app printed what was typed (${JSON.stringify(recorded.trim())})`);

    // ---- replay: the same trace onto a fresh window through the real driver.
    const replayApp = launchEntry(REPLAY_TITLE);
    let replayed = "";
    replayApp.stdout.on("data", (chunk: Buffer) => {
      replayed += chunk.toString();
    });
    const replayWindow = await waitWindow(REPLAY_TITLE);
    check(replayWindow !== null, "replay window opened");
    if (replayWindow === null) throw new Error("no replay window");

    const port = driverReplayPort(call);
    const found = await port.findWindow("Zenity", REPLAY_TITLE);
    check(found !== null, "the port found the window by app and title");
    if (found) {
      const frame = await captureWindowFrame(call, found);
      const png = frame ? Buffer.from(frame, "base64") : Buffer.alloc(0);
      check(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), `a frame of the window is a real PNG (${png.length} bytes)`);
    }

    const names = [...replayParameters(recordedTrace).values()];
    const parameters = Object.fromEntries(names.map((name) => [name, TYPED]));
    const result = await replayTrace(recordedTrace, desktopReplayExecutor(port), parameters);
    console.log(`replay: ${JSON.stringify(result)}`);
    check(result.status === "completed", "the replay completed every step");
    await sleep(1500);
    check(replayed.trim() === TYPED, `the replayed app printed the parameter value (${JSON.stringify(replayed.trim())})`);

    // ---- pixel path: a click taught by position, replayed as a click at that point.
    const clickApp = spawn("zenity", ["--info", "--title=TeachE2E-Click", "--text=click me"], { stdio: ["pipe", "pipe", "pipe"] });
    let clickExited = false;
    clickApp.on("exit", () => {
      clickExited = true;
    });
    const clickWindow = await waitWindow("TeachE2E-Click");
    check(clickWindow !== null, "click window opened");
    if (clickWindow !== null && found) {
      const target = await port.findWindow("Zenity", "TeachE2E-Click");
      const answer = await call("get_window_state", { pid: Number(target?.id.split(":")[0]), window_id: Number(target?.id.split(":")[1]), tree_format: "elements" });
      const rows = (answer?.result as { structuredContent?: { elements?: Array<{ label?: string; screenshot_frame?: { x: number; y: number; w: number; h: number } }> } })?.structuredContent?.elements ?? [];
      const button = rows.find((row) => row.label === "OK" && row.screenshot_frame);
      check(button !== undefined, "the driver reported the OK button's position");
      if (target && button?.screenshot_frame) {
        const point = { x: Math.round(button.screenshot_frame.x + button.screenshot_frame.w / 2), y: Math.round(button.screenshot_frame.y + button.screenshot_frame.h / 2) };
        const clickTrace: TeachTrace = {
          id: "live-e2e-click",
          name: "click a button by position",
          app: "Zenity",
          status: "ready",
          startedAt: Date.now(),
          steps: [{ index: 0, at: 0, action: "click", app: "Zenity", window: "TeachE2E-Click", target: point }],
        };
        const clickResult = await replayTrace(clickTrace, desktopReplayExecutor(port), {});
        check(clickResult.status === "completed", "the pixel click replay completed");
        await sleep(1200);
        check(clickExited, "the window closed, so the click landed on the button");
      }
    }

    await rm(scratch, { recursive: true, force: true });
    void readFile; // keep the import list honest if a check is skipped later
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
