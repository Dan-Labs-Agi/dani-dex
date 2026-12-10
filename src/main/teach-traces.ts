import { join } from "node:path";
import { app } from "electron";
import { TeachFrameStore } from "../backend/teach-frames";
import { TeachTraceStore } from "../backend/teach-trace-store";

let store: TeachTraceStore | null = null;
let frames: TeachFrameStore | null = null;

/** The one store of recorded demonstrations, shared by the IPC handlers and the agent's tools. */
export function teachTraces(): TeachTraceStore {
  store ??= new TeachTraceStore(join(app.getPath("userData"), "teach-traces"));
  return store;
}

/** The pictures beside the recorded steps, one PNG per step, in the recordings folder. */
export function teachFrames(): TeachFrameStore {
  frames ??= new TeachFrameStore(join(app.getPath("userData"), "teach-traces", "frames"));
  return frames;
}
