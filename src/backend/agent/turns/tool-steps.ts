import { type AgentStepKind, CONVERSATION_TRACE_TEXT_LIMIT } from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import type { ThreadItem } from "../../protocol";
import {
  isToolItem,
  type ToolStepEnd,
  toolActivity,
  toolApp,
  toolFailureText,
  toolProgressText,
  toolStepEnd,
} from "../conversation/thread-items";
import { type GeneratedMediaKind, generatedMediaKind, imageGenerationFailure } from "../media/image-generation";

export interface ToolStep {
  detail: string;
  activity: AgentStepKind;
  app: string | null;
  end: ToolStepEnd | null;
  error: string | null;
}

export function toolStep(item: ThreadItem, completed: boolean, redact: (text: string) => string): ToolStep | null {
  const media = generatedMediaKind(item);
  if (!media && !isToolItem(item)) return null;
  const mediaFailure = media && completed ? imageGenerationFailure(item) : null;
  const end = completed ? (mediaFailure === null ? toolStepEnd(item) : "failed") : null;
  return {
    detail:
      (media ? mediaProgressText(media, end) : toolProgressText(item, completed)) ??
      sourceText("status.agent.toolResultReviewing"),
    activity: toolActivity(item),
    app: toolApp(item),
    end,
    error:
      mediaFailure === null
        ? completed
          ? toolFailureText(item, redact)
          : null
        : redact(mediaFailure).slice(0, CONVERSATION_TRACE_TEXT_LIMIT),
  };
}

function mediaProgressText(kind: GeneratedMediaKind, end: ToolStepEnd | null): string | null {
  if (end === "failed") return sourceText("status.agent.toolStepFailed");
  if (end !== null) return null;
  return sourceText(kind === "video" ? "status.agent.videoMaking" : "status.agent.imageMaking");
}
