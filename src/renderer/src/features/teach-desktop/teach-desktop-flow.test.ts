import type { TeachCaptureStatus, TeachTrace } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { discardTeachDesktop, startTeachDesktop, stopTeachDesktop, type TeachDesktopCalls } from "./teach-desktop-flow";

const trace = (steps = 0): TeachTrace => ({
  id: "t1",
  name: "Check in a guest",
  status: "recording",
  startedAt: 1,
  steps: Array.from({ length: steps }, (_, index) => ({ index, at: index, action: "click" as const })),
});

function calls(capture: TeachCaptureStatus) {
  const log: string[] = [];
  const fake: TeachDesktopCalls = {
    teachStart: async () => {
      log.push("start");
      return trace();
    },
    teachCaptureStart: async () => {
      log.push("capture-start");
      return capture;
    },
    teachCaptureStop: async () => {
      log.push("capture-stop");
      return { state: "idle", steps: 0 };
    },
    teachCaptureStatus: async () => capture,
    teachStop: async () => {
      log.push("stop");
      return trace(3);
    },
    teachDelete: async () => {
      log.push("delete");
      return undefined;
    },
  };
  return { fake, log };
}

describe("startTeachDesktop", () => {
  it("starts recording when the capture runs", async () => {
    const { fake, log } = calls({ state: "capturing", steps: 0 });
    expect(await startTeachDesktop(fake, "Check in a guest")).toEqual({
      kind: "recording",
      id: "t1",
      name: "Check in a guest",
    });
    expect(log).toEqual(["start", "capture-start"]);
  });

  it("deletes the empty recording and reports a missing Accessibility permission", async () => {
    const { fake, log } = calls({ state: "accessibility_denied", steps: 0 });
    expect(await startTeachDesktop(fake, "x")).toEqual({ kind: "denied" });
    expect(log).toEqual(["start", "capture-start", "delete"]);
  });

  it("reports unsupported systems and helper errors without keeping the recording", async () => {
    const unsupported = calls({ state: "unsupported", steps: 0 });
    expect(await startTeachDesktop(unsupported.fake, "x")).toEqual({ kind: "unsupported" });
    const broken = calls({ state: "error", steps: 0, reason: "helper exited" });
    expect(await startTeachDesktop(broken.fake, "x")).toEqual({ kind: "error", reason: "helper exited" });
    expect(broken.log).toContain("delete");
  });

  it("deletes the empty recording when starting capture rejects", async () => {
    const { fake, log } = calls({ state: "idle", steps: 0 });
    fake.teachCaptureStart = async () => {
      throw new Error("Capture could not start");
    };
    await expect(startTeachDesktop(fake, "x")).rejects.toThrow("Capture could not start");
    expect(log).toEqual(["start", "delete"]);
  });
});

it("stops capture before discarding the recording", async () => {
  const { fake, log } = calls({ state: "capturing", steps: 3 });
  await discardTeachDesktop(fake, "t1");
  expect(log).toEqual(["capture-stop", "delete"]);
});

describe("stopTeachDesktop", () => {
  it("stops the capture before closing the recording and counts the steps", async () => {
    const { fake, log } = calls({ state: "capturing", steps: 3 });
    expect(await stopTeachDesktop(fake, "t1")).toEqual({ id: "t1", steps: 3 });
    expect(log).toEqual(["capture-stop", "stop"]);
  });
});
