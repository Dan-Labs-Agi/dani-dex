import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { Effect } from "effect";
import { app, BrowserWindow, protocol } from "electron";
import { VideoReader } from "../../../src/main/video-reader";

function argument(name: string): string {
  const value = process.argv.find((item) => item.startsWith(`--${name}=`));
  if (!value) throw new Error(`Missing --${name}=`);
  return value.slice(name.length + 3);
}

protocol.registerSchemesAsPrivileged([
  { scheme: "openbot-video", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
app.setPath("userData", argument("user-data"));
app.on("window-all-closed", () => undefined);

void app.whenReady().then(async () => {
  const recordings: number[] = [];
  const reader = new VideoReader({
    runtimeDirectory: argument("user-data"),
    target: null,
    transcribe: (wav) =>
      Effect.sync(() => {
        recordings.push(wav.byteLength);
        return { text: "decoded voice note" };
      }),
  });
  try {
    const text = await Effect.runPromise(reader.transcribeSound(argument("audio")));
    assert.equal(text, "decoded voice note");
    assert.equal(recordings.length, 1);
    const seconds = ((recordings[0] ?? 0) - 44) / 32_000;
    assert.ok(Math.abs(seconds - 2) < 0.2, `Decoded ${seconds}s of a 2s recording.`);
    const damaged = await Effect.runPromise(Effect.result(reader.transcribeSound(argument("damaged"))));
    assert.equal(damaged._tag, "Failure");
    assert.deepEqual(
      BrowserWindow.getAllWindows().map((window) => [window.isDestroyed(), window.webContents.getURL()]),
      [],
    );
    writeFileSync(argument("report"), `${JSON.stringify({ passed: true, seconds, damagedRejected: true }, null, 2)}\n`);
    app.exit(0);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    app.exit(1);
  }
});
