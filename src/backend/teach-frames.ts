import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TeachTraceStore } from "./teach-trace-store";
import { type DriverCall, captureWindowFrame } from "./teach-desktop-port";
import type { DesktopWindow } from "./teach-desktop-executor";

/** A frame is a small picture of the window. Anything larger than this is not a frame. */
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * The picture beside each recorded step, one PNG per step. A frame is evidence of what the step acted on, so
 * a step whose frame could not be read keeps no frame rather than a stale one from another step.
 */
export class TeachFrameStore {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
  }

  async save(traceId: string, index: number, base64: string): Promise<string | null> {
    if (!/^[0-9a-f-]{36}$/u.test(traceId) || !Number.isInteger(index) || index < 0) return null;
    let png: Buffer;
    try {
      png = Buffer.from(base64, "base64");
    } catch {
      return null;
    }
    if (png.length === 0 || png.length > MAX_FRAME_BYTES || !png.subarray(0, 8).equals(PNG_MAGIC)) return null;
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const path = join(this.#directory, `${traceId}-${index}.png`);
    await writeFile(path, png, { mode: 0o600 });
    return path;
  }

  async remove(traceId: string, count: number): Promise<void> {
    for (let index = 0; index < count; index += 1) {
      await rm(join(this.#directory, `${traceId}-${index}.png`), { force: true });
    }
  }
}

export interface FrameRecorderOptions {
  call: DriverCall;
  frames: TeachFrameStore;
  store: TeachTraceStore;
}

/**
 * Puts a frame on the step just recorded. The frame is the window the step was taught in, read after the step
 * finished, so it shows what the step produced rather than what it was aimed at.
 */
export async function recordStepFrame(
  options: FrameRecorderOptions,
  traceId: string,
  window: DesktopWindow | null,
): Promise<string | null> {
  if (!window) return null;
  const png = await captureWindowFrame(options.call, window);
  if (!png) return null;
  const trace = await options.store.get(traceId);
  const step = trace.steps[trace.steps.length - 1];
  if (!step) return null;
  const path = await options.frames.save(traceId, step.index, png);
  if (!path) return null;
  await options.store.attachScreenshot(traceId, step.index, path);
  return path;
}
