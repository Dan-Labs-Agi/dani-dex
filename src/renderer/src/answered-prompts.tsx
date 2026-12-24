import { createSignal } from "solid-js";
import { createSimpleContext } from "./simple-context";

type PromptMarkers = Record<string, string | undefined>;

const NO_MARKERS: PromptMarkers = {};

const NO_ANSWERS: readonly AnsweredApproval[] = [];
const KEPT_ANSWERS = 200;

export interface AnsweredApproval {
  agentId: string;
  turnId: string;
  requestId: string;
  outcome: "allowed" | "always" | "denied";
  at: number;
}

export interface ApprovalAnswers {
  list: () => readonly AnsweredApproval[];
  add: (answer: AnsweredApproval) => void;
}

interface ServerPromptMarkers {
  presentedPromptResolutions: () => PromptMarkers;
  setPresentedPromptResolutions: (update: (current: PromptMarkers) => PromptMarkers) => void;
  submittedPromptRequests: () => PromptMarkers;
  setSubmittedPromptRequests: (update: (current: PromptMarkers) => PromptMarkers) => void;
}

const AnsweredPrompts = createSimpleContext({
  name: "Answered prompts",
  init: () => {
    const [presentedByServer, setPresentedByServer] = createSignal<Record<string, PromptMarkers | undefined>>({});
    const [submittedByServer, setSubmittedByServer] = createSignal<Record<string, PromptMarkers | undefined>>({});

    function promptMarkersFor(serverId: string): ServerPromptMarkers {
      return {
        presentedPromptResolutions: () => presentedByServer()[serverId] ?? NO_MARKERS,
        setPresentedPromptResolutions: (update) =>
          setPresentedByServer((current) => ({ ...current, [serverId]: update(current[serverId] ?? NO_MARKERS) })),
        submittedPromptRequests: () => submittedByServer()[serverId] ?? NO_MARKERS,
        setSubmittedPromptRequests: (update) =>
          setSubmittedByServer((current) => ({ ...current, [serverId]: update(current[serverId] ?? NO_MARKERS) })),
      };
    }

    const [answersByServer, setAnswersByServer] = createSignal<Record<string, readonly AnsweredApproval[] | undefined>>(
      {},
    );

    function approvalAnswersFor(serverId: string): ApprovalAnswers {
      return {
        list: () => answersByServer()[serverId] ?? NO_ANSWERS,
        add: (answer) =>
          setAnswersByServer((current) => ({
            ...current,
            [serverId]: [...(current[serverId] ?? NO_ANSWERS), answer].slice(-KEPT_ANSWERS),
          })),
      };
    }

    return { promptMarkersFor, approvalAnswersFor };
  },
});

export const AnsweredPromptsProvider = AnsweredPrompts.provider;
export const useAnsweredPrompts = AnsweredPrompts.use;
