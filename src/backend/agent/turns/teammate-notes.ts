import type { ConversationMessage, ConversationSubagent, ConversationTurnTrace } from "@dani-dex/contracts/ipc";

const NO_RESULT_STEP_LIMIT = 6;
const NO_RESULT_FILE_LIMIT = 8;
const NO_RESULT_TEXT_LIMIT = 160;

export function noResultNote(
  messages: readonly ConversationMessage[],
  turnId: string,
  trace: ConversationTurnTrace | null,
  subagents: readonly ConversationSubagent[] | undefined,
  redact: (text: string) => string,
): string {
  const line = (text: string) => redact(text).replace(/\s+/gu, " ").trim().slice(0, NO_RESULT_TEXT_LIMIT);
  const steps = trace?.steps.filter((step) => step.kind === "tool") ?? [];
  const files = messages
    .filter((message) => message.author === "assistant" && message.turnId === turnId)
    .flatMap((message) => message.attachments ?? [])
    .map((file) => line(file.name));
  const running = (subagents ?? []).filter((subagent) => subagent.status === "running");
  const evidence: string[] = [];
  if (steps.length > 0) {
    const failed = steps.filter((step) => step.failed).length;
    const shown = steps
      .slice(-NO_RESULT_STEP_LIMIT)
      .map(
        (step) =>
          `${line(step.command ?? step.text ?? "") || "tool"} (${step.endedAt === null ? "not finished" : step.failed ? "failed" : "completed"})`,
      );
    evidence.push(`Tool steps in the turn: ${steps.length}, failed: ${failed}. Last steps: ${shown.join("; ")}.`);
  }
  if (files.length > 0)
    evidence.push(`Files that the turn made (${files.length}): ${files.slice(-NO_RESULT_FILE_LIMIT).join(", ")}.`);
  if (running.length > 0)
    evidence.push(
      `Background work of the turn still runs (${running.length}): ${running
        .slice(0, NO_RESULT_STEP_LIMIT)
        .map((subagent) => line(subagent.title) || "subagent")
        .join("; ")}.`,
    );
  const unblock =
    running.length > 0
      ? "Do not send the same request again while the background work runs. Wait for it, or ask the teammate for its state."
      : evidence.length > 0
        ? "Do not send the same request again. Check the steps and files above first, then finish the rest yourself or ask the teammate only for the part that is missing."
        : "Check what is done, then finish the rest yourself or send the teammate a narrower request.";
  return [
    "Status: blocked",
    "Result: dani-dex note, not written by this teammate: the teammate's turn ended with no written result and no error. The requested work can be unfinished.",
    `Evidence: ${evidence.length > 0 ? evidence.join(" ") : "none"}`,
    `Unblock: ${unblock}`,
  ].join("\n");
}

const ENDED_TASK_REPORT_REASON_LIMIT = 2_000;

export function endedTaskReportNote(reason: string | null, fallback: string): string {
  return [
    "Status: blocked",
    `Result: dani-dex note, not written by this teammate: the task for this request ended, but the teammate's turn that read its result ended before the teammate answered. ${(reason ?? fallback).slice(0, ENDED_TASK_REPORT_REASON_LIMIT)}`,
    "Evidence: none",
    "Unblock: The teammate's chat has the task result. Send the request again if you still need the answer.",
  ].join("\n");
}
