import type { PinnedMessagesSnapshot } from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import { Effect, Result } from "effect";
import { MessagePinRefused } from "../backend/conversations/message-pins";

type MessagePinRefusal = MessagePinRefused["reason"];

export class MessagePinRefusedError extends Error {
  readonly reason: MessagePinRefusal;

  constructor(reason: MessagePinRefusal) {
    super(
      reason === "limit" ? sourceText("error.backend.messagePinLimit") : sourceText("error.backend.messagePinNotFound"),
    );
    this.reason = reason;
  }
}

export async function runMessagePin(
  operation: Effect.Effect<PinnedMessagesSnapshot, MessagePinRefused | { readonly cause: unknown }>,
): Promise<PinnedMessagesSnapshot> {
  const result = await Effect.runPromise(Effect.result(operation));
  if (Result.isSuccess(result)) return result.success;
  const failure = result.failure;
  if (failure instanceof MessagePinRefused) throw new MessagePinRefusedError(failure.reason);
  throw failure.cause;
}
