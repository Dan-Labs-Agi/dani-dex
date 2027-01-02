import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { ATTACHMENT_LIMITS, INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { Effect, Result } from "effect";
import { type InboundFile, type MessagingAdapter, MessagingAdapterError } from "./messaging-types";

const VOICE_NOTE_TEXT_LIMIT = 8_000;

export type VoiceNoteTranscriber = (path: string) => Effect.Effect<string, { readonly reason: string }>;

type Warn = (error: unknown, message: string) => void;

export const downloadInboundFiles = Effect.fn("Messaging.downloadInboundFiles")(function* (
  adapter: MessagingAdapter,
  files: readonly InboundFile[],
  staging: string,
  warn: Warn,
) {
  const paths: string[] = [];
  const saved = new Map<InboundFile, string>();
  const skipped = new Map<InboundFile, string>();
  let total = 0;
  for (const [index, file] of files.entries()) {
    if (paths.length >= INPUT_LIMITS.attachments) {
      skipped.set(file, `more than ${INPUT_LIMITS.attachments} files`);
      continue;
    }
    if (file.size > ATTACHMENT_LIMITS.fileBytes || total + file.size > ATTACHMENT_LIMITS.totalBytes) {
      skipped.set(file, "too large");
      continue;
    }
    const downloaded = yield* Effect.result(
      Effect.gen(function* () {
        yield* Effect.tryPromise({
          try: () => mkdir(join(staging, String(index)), { recursive: true, mode: 0o700 }),
          catch: (cause) => new MessagingAdapterError({ cause }),
        });
        const destination = join(staging, String(index), basename(file.name) || "file");
        yield* adapter.download(
          file,
          destination,
          Math.min(ATTACHMENT_LIMITS.fileBytes, ATTACHMENT_LIMITS.totalBytes - total),
        );
        return destination;
      }),
    );
    if (Result.isFailure(downloaded)) {
      const cause = downloaded.failure.cause;
      skipped.set(file, tooLarge(cause) ? "too large" : "the download failed; the sender can send it again");
      warn(cause, "A messaging file did not download.");
    } else {
      total += file.size;
      paths.push(downloaded.success);
      saved.set(file, downloaded.success);
    }
  }
  return { paths, saved, skipped };
});

export const voiceNoteTexts = Effect.fn("Messaging.voiceNoteTexts")(function* (
  transcribe: VoiceNoteTranscriber | null,
  files: readonly InboundFile[],
  saved: ReadonlyMap<InboundFile, string>,
  warn: Warn,
) {
  const texts: string[] = [];
  for (const file of files) {
    const path = file.voiceNote ? saved.get(file) : undefined;
    if (!transcribe || !path) continue;
    texts.push(
      yield* transcribe(path).pipe(
        Effect.map((transcript) =>
          transcript.length > VOICE_NOTE_TEXT_LIMIT
            ? `${transcript.slice(0, VOICE_NOTE_TEXT_LIMIT)}\n(The transcript is cut here. Listen to the attached file ${file.name}.)`
            : transcript,
        ),
        Effect.catch((error) => {
          warn(error, "A voice note was not transcribed.");
          return Effect.succeed(`(dani-dex could not transcribe the voice note ${file.name}.)`);
        }),
      ),
    );
  }
  return texts;
});

function tooLarge(cause: unknown): boolean {
  if (!(cause instanceof Error)) return false;
  return (
    (isDynamicRecord(cause) && cause.code === "too_large") ||
    cause.message === "file_too_large" ||
    cause.message.endsWith("file is too big")
  );
}
