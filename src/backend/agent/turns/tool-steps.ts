import { type AgentStepKind, CONVERSATION_TRACE_TEXT_LIMIT } from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import type { ThreadItem } from "../../protocol";
import {
  isToolItem,
  TOOL_RESULT_PROGRESS,
  type ToolStepEnd,
  toolActivity,
  toolApp,
  toolFailureText,
  toolProgressText,
  toolStepEnd,
  withPlainToolServer,
} from "../conversation/thread-items";
import { type GeneratedMediaKind, generatedMediaKind, imageGenerationFailure } from "../media/image-generation";

export interface ToolStep {
  detail: string;
  activity: AgentStepKind;
  app: string | null;
  end: ToolStepEnd | null;
  error: string | null;
}

export function toolStep(
  reported: ThreadItem,
  completed: boolean,
  denied: boolean,
  redact: (text: string) => string,
): ToolStep | null {
  const item = withPlainToolServer(reported);
  const media = generatedMediaKind(item);
  if (!media && !isToolItem(item)) return null;
  const mediaFailure = media && completed ? imageGenerationFailure(item) : null;
  const end = completed ? stepEnd(item, denied, mediaFailure !== null) : null;
  return {
    detail: stepText(item, media, end),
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

function stepEnd(item: ThreadItem, denied: boolean, mediaFailed: boolean): ToolStepEnd {
  if (denied) return "declined";
  return mediaFailed ? "failed" : toolStepEnd(item);
}

function stepText(item: ThreadItem, media: GeneratedMediaKind | null, end: ToolStepEnd | null): string {
  if (end === "failed") return sourceText("status.agent.toolStepFailed");
  if (end === "declined" || (media && end !== null)) return TOOL_RESULT_PROGRESS;
  if (media) return sourceText(media === "video" ? "status.agent.videoMaking" : "status.agent.imageMaking");
  return toolProgressText(item, end !== null) ?? TOOL_RESULT_PROGRESS;
}
