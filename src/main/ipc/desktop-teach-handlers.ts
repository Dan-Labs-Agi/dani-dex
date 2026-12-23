import type { DesktopTeachScreen, DesktopTeachStopInput } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";

export interface DesktopTeachIpcDependencies {
  desktopTeach: {
    start(): Promise<void>;
    stop(input: DesktopTeachStopInput): Promise<DesktopTeachScreen[]>;
  };
}

function parseDesktopTeachStop(value: unknown): DesktopTeachStopInput {
  if (!isDynamicRecord(value) || typeof value.save !== "boolean") throw new Error("Invalid desktop teach request.");
  return { save: value.save };
}

export function desktopTeachIpcHandlers({
  desktopTeach,
}: DesktopTeachIpcDependencies): Pick<IpcGroupHandlers, "desktopTeach"> {
  return {
    desktopTeach: {
      start: handler(() => desktopTeach.start()),
      stop: payloadHandler(parseDesktopTeachStop, (input) => desktopTeach.stop(input)),
    },
  };
}
