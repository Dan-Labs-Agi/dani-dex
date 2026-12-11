import type { TeachCaptureStatus, TeachTrace } from "@openbot/contracts/ipc";

/** The calls the recording flow makes. The app port provides them; a test provides fakes. */
export interface TeachDesktopCalls {
  teachStart(input: { name: string; app?: string }): Promise<TeachTrace>;
  teachCaptureStart(input: { id: string }): Promise<TeachCaptureStatus>;
  teachCaptureStop(): Promise<TeachCaptureStatus>;
  teachCaptureStatus(): Promise<TeachCaptureStatus>;
  teachStop(input: { id: string }): Promise<TeachTrace>;
  teachDelete(input: { id: string }): Promise<undefined>;
}

export type TeachDesktopStart =
  | { kind: "recording"; id: string; name: string }
  | { kind: "denied" }
  | { kind: "unsupported" }
  | { kind: "error"; reason: string };

/**
 * Creates the recording, then turns the input capture on. A capture that cannot run (no Accessibility
 * permission, not a Mac, helper error) deletes the empty recording so nothing is left half-started.
 */
export async function startTeachDesktop(calls: TeachDesktopCalls, name: string): Promise<TeachDesktopStart> {
  const trace = await calls.teachStart({ name });
  const capture = await calls.teachCaptureStart({ id: trace.id }).catch(async (error: unknown) => {
    await calls.teachDelete({ id: trace.id }).catch(() => undefined);
    throw error;
  });
  if (capture.state === "capturing" || capture.state === "starting") {
    return { kind: "recording", id: trace.id, name: trace.name };
  }
  await calls.teachDelete({ id: trace.id }).catch(() => undefined);
  if (capture.state === "accessibility_denied") return { kind: "denied" };
  if (capture.state === "unsupported") return { kind: "unsupported" };
  return { kind: "error", reason: capture.reason ?? capture.state };
}

export interface TeachDesktopStop {
  id: string;
  steps: number;
}

/** Stops the capture first so the last events land, then closes the recording. */
export async function stopTeachDesktop(calls: TeachDesktopCalls, id: string): Promise<TeachDesktopStop> {
  await calls.teachCaptureStop();
  const trace = await calls.teachStop({ id });
  return { id: trace.id, steps: trace.steps.length };
}

export async function discardTeachDesktop(calls: TeachDesktopCalls, id: string): Promise<void> {
  await calls.teachCaptureStop();
  await calls.teachDelete({ id });
}
