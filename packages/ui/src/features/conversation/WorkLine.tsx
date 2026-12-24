import { createMemo, For, onSettled, Show } from "solid-js";
import { ACTIVITY_ICON_WORDS, ActivityIcon, type ActivityIconKind } from "../../activity-icon";
import { Button } from "../../button";
import { ChevronRight } from "../../icons";
import { useText } from "../../text";
import { type AgentWork, useWorkCount } from "./AgentActivity";
import { type AgentStep, type AgentStepsTrace, createAgentStepsView, memorySummary, workSummary } from "./AgentSteps";

const NO_STEPS: readonly AgentStep[] = [];
const STACK_LIMIT = 4;

const END_WORDS = {
  done: { alone: "chat.work.done", counted: "chat.work.doneAfter" },
  failed: { alone: "chat.work.failed", counted: "chat.work.failedAfter" },
  stopped: { alone: "chat.work.stopped", counted: "chat.work.stoppedAfter" },
} as const;

export function useWorkWords() {
  const { t } = useText();
  return (line: { work: AgentWork; detail?: string | null | undefined; waitingFor?: string | null | undefined }) => {
    const provider = line.waitingFor;
    if (provider) return t("chat.activity.waitingFor", { provider });
    if (line.work.state === "waiting") return t("uiBlock.status.waiting");
    return line.detail || t(line.work.state === "writing" ? "chat.work.write" : ACTIVITY_ICON_WORDS[line.work.kind]);
  };
}

export function WorkLine(props: {
  agentName: string | undefined;
  work: AgentWork;
  detail?: string | null | undefined;
  waitingText?: string | null | undefined;
  waitingFor?: string | null | undefined;
  kinds?: readonly ActivityIconKind[] | undefined;
  steps?: readonly AgentStep[] | undefined;
  stepsOpenByDefault?: boolean | undefined;
  trace?: AgentStepsTrace | undefined;
}) {
  const text = useText();
  const { t } = text;
  const workCount = useWorkCount();
  const workWords = useWorkWords();
  const steps = () => props.steps ?? NO_STEPS;
  const view = createAgentStepsView({
    get steps() {
      return steps();
    },
    get defaultOpen() {
      return props.stepsOpenByDefault === true;
    },
    get trace() {
      return props.trace;
    },
  });
  const live = createMemo(
    () => props.work.state === "working" || props.work.state === "writing" || props.work.state === "waiting",
  );
  const seenLive = createMemo<boolean>((seen) => seen === true || live());
  const liveWords = () => workWords(props);
  const count = (length: "long" | "short") => {
    const { steps: tools, ms } = props.work;
    const counted = tools > 0 ? t("chat.steps.count", { count: tools }) : "";
    return workCount(live() ? counted : (workSummary(steps(), text) ?? counted), ms, length);
  };
  const endWords = (length: "long" | "short") => {
    const counted = count(length);
    const state = props.work.state;
    if (state === "failed" || state === "stopped")
      return counted ? t(END_WORDS[state].counted, { count: counted }) : t(END_WORDS[state].alone);
    if (counted) return counted;
    return state === "done" ? t(END_WORDS.done.alone) : t("chat.steps.list");
  };
  const status = () => {
    const name = props.agentName ?? t("chat.activity.agentFallback");
    const provider = props.waitingFor;
    if (live())
      return provider
        ? t("chat.activity.waitingStatus", { name, provider })
        : t("chat.activity.status", { name, label: props.waitingText || liveWords() });
    const counted = count("long");
    const result =
      props.work.state === "done" && counted ? t(END_WORDS.done.counted, { count: counted }) : endWords("long");
    return t("chat.work.endStatus", { name, result });
  };
  const iconState = () => {
    if (live()) return props.waitingFor ? "rest" : "run";
    return props.work.state === "done" && seenLive() ? "run" : "rest";
  };
  const expanded = () => (view.open() ? "true" : "false");
  const controls = () => (view.open() ? view.panelId : undefined);
  const toggleLabel = () => t(view.open() ? "chat.steps.hide" : "chat.steps.show");
  return (
    <div class="work-line" data-work={props.work.state}>
      <Show when={seenLive()}>
        <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" aria-label={status()} />
      </Show>
      <div class="work-line-row">
        <div class="work-line-main">
          <Show when={props.work.state !== "ended"}>
            <ActivityIcon kind={props.work.kind} state={iconState()} size={20} class="work-line-icon" />
          </Show>
          <WorkIconStack kinds={props.kinds ?? []} />
          <Show
            when={live()}
            fallback={
              <>
                <Show when={props.work.state === "done" && count("long")}>
                  <span class="sr-only">{t("chat.work.done")}</span>
                </Show>
                <span class="agent-activity-count">{endWords("long")}</span>
                <span class="agent-activity-count agent-activity-count-short">{endWords("short")}</span>
              </>
            }
          >
            <Show when={liveWords()} keyed>
              {(words) => <span class="agent-activity-words">{words}</span>}
            </Show>
            <span class="agent-activity-count">{count("long")}</span>
            <span class="agent-activity-count agent-activity-count-short">{count("short")}</span>
          </Show>
          <Show when={memorySummary(steps(), text)}>
            {(memory) => <span class="work-line-memory">{memory()}</span>}
          </Show>
          <Show when={steps().length > 0}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              class="work-line-toggle"
              aria-expanded={expanded()}
              aria-controls={controls()}
              aria-label={toggleLabel()}
              onClick={view.toggle}
            >
              <ChevronRight class="agent-steps-chevron" aria-hidden="true" />
            </Button>
          </Show>
        </div>
        <Show when={props.trace}>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            class="work-line-trace"
            aria-haspopup="dialog"
            onClick={view.openTrace}
          >
            {t("chat.trace.title")}
          </Button>
        </Show>
      </div>
      <view.panel live={live()} />
    </div>
  );
}

function WorkIconStack(props: { kinds: readonly ActivityIconKind[] }) {
  const { t, format } = useText();
  let drawn = false;
  onSettled(() => {
    drawn = true;
  });
  const shown = createMemo(() => props.kinds.slice(-STACK_LIMIT));
  const hidden = () => props.kinds.length - shown().length;
  const label = () => format.list(props.kinds.map((kind) => t(ACTIVITY_ICON_WORDS[kind])));
  return (
    <Show when={props.kinds.length > 0}>
      <span class="work-line-stack" role="img" aria-label={label()}>
        <Show when={hidden() > 0}>
          <span class="work-line-stack-more">{t("chat.work.more", { count: hidden() })}</span>
        </Show>
        <For each={shown()}>
          {(kind) => (
            <span class="work-line-stack-icon" data-enters={drawn ? "" : undefined}>
              <ActivityIcon kind={kind} state="rest" />
            </span>
          )}
        </For>
      </span>
    </Show>
  );
}
