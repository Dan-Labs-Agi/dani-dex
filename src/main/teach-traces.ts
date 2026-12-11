import { createRequire } from "node:module";
import { join } from "node:path";
import { TeachFrameStore } from "../backend/teach-frames";
import { TeachTraceStore } from "../backend/teach-trace-store";

const requireModule = createRequire(import.meta.url);

/**
 * Electron's `app` is reached when a store is first built, not when this file loads: the agent's own
 * tools import it, and those run in a plain Node process where the `electron` module exports no `app`.
 */
const recordingsFolder = (): string =>
  join((requireModule("electron") as typeof import("electron")).app.getPath("userData"), "teach-traces");

let store: TeachTraceStore | null = null;
let frames: TeachFrameStore | null = null;

/** The one store of recorded demonstrations, shared by the IPC handlers and the agent's tools. */
export function teachTraces(): TeachTraceStore {
  store ??= new TeachTraceStore(recordingsFolder());
  return store;
}

/** The pictures beside the recorded steps, one PNG per step, in the recordings folder. */
export function teachFrames(): TeachFrameStore {
  frames ??= new TeachFrameStore(join(recordingsFolder(), "frames"));
  return frames;
}
