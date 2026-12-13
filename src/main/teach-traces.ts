import { join } from "node:path";
import { app } from "electron";
import { TeachTraceStore } from "../backend/teach/teach-trace-store";

let store: TeachTraceStore | null = null;

/** The one store of recorded demonstrations, shared by the IPC handlers and the agent's tools. */
export function teachTraces(): TeachTraceStore {
  store ??= new TeachTraceStore(join(app.getPath("userData"), "teach-traces"));
  return store;
}
