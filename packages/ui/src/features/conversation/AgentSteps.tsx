import type { ConversationMemoryChange } from "@dani-dex/contracts/ipc";
import { countConversationMemoryChanges } from "@dani-dex/contracts/ipc";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import { ActivityIcon, type ActivityIconKind } from "../../activity-icon";
import { Badge } from "../../badge";
import { Button } from "../../button";
import { ChevronRight } from "../../icons";
import { type TextValue, useText } from "../../text";
import { prefersReducedMotion } from "../../utils";
import { useDuration } from "./Subagents";
import { type TraceKeyboard, type TraceSpan, TraceWaterfallDialog } from "./TraceWaterfall";

export type AgentStep =
  | { id: string; kind: "thinking"; text: string }
  | {
      id: string;
      kind: "progress";
      text: string;
      activity?: ActivityIconKind | undefined;
      endedAt?: number | undefined;
      error?: string | undefined;
    }
  | { id: string; kind: "note"; text: string }
  | { id: string; kind: "memory"; change: ConversationMemoryChange }
  | { id: string; kind: "memory-summary"; text: string };

const STEPS_MAX_HEIGHT = 220;

const MEMORY_ACTION_LABEL = {
  saved: "chat.steps.saved",
  updated: "chat.steps.updated",
  forgotten: "chat.steps.forgotten",
  notChanged: "chat.steps.notChanged",
} as const;

export function AgentStepList(props: {
  steps: readonly AgentStep[];
  live: boolean;
  id?: string;
  focus?: { id: string } | null | undefined;
}) {
  const { t } = useText();
  const [contentHeight, setContentHeight] = createSignal(0);
  let content: HTMLOListElement | undefined;
  let drawn = false;
  onSettled(() => {
    drawn = true;
    const element = content;
    if (!element) return;
    const observer = new ResizeObserver(() => setContentHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  });
  createEffect(
    () => props.focus,
    (focus) => {
      if (!focus) return;
      const step = content?.querySelector(`[data-step-id="${CSS.escape(focus.id)}"]`);
      step?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    },
  );
  const capped = () => contentHeight() > STEPS_MAX_HEIGHT;
  const scrolls = () => !props.live && capped();
  const offset = () => (props.live && capped() ? STEPS_MAX_HEIGHT - contentHeight() : 0);
  const newestStep = createMemo(() => props.steps.findLastIndex((step) => step.kind !== "note"));
  return (
    <section
      id={props.id}
      class="agent-steps-viewport"
      aria-label={t("chat.steps.list")}
      data-capped={capped() ? "" : undefined}
      data-scrolls={scrolls() ? "" : undefined}
      tabindex={scrolls() ? 0 : undefined}
    >
      <ol ref={content} class="agent-steps-list" style={{ transform: `translateY(${offset()}px)` }}>
        <For each={props.steps} keyed={(step) => step.id}>
          {(step, index) => (
            <li
              class="agent-step"
              data-kind={step().kind}
              data-step-id={step().id}
              data-focused={props.focus?.id === step().id ? "" : undefined}
            >
              <Show when={step().kind !== "note"} fallback={<span class="agent-step-icon" aria-hidden="true" />}>
                <StepIcon step={step()} newest={props.live && index() === newestStep()} arrives={drawn} />
              </Show>
              <StepBody step={step()} />
            </li>
          )}
        </For>
      </ol>
    </section>
  );
}

function StepBody(props: { step: AgentStep }) {
  const text = useText();
  const failure = () => (props.step.kind === "progress" && props.step.error ? props.step : undefined);
  return (
    <Show when={failure()} fallback={stepBody(props.step, text)}>
      {(step) => <FailedStep text={text.sourceText(step().text)} error={step().error} />}
    </Show>
  );
}

function stepBody(step: AgentStep, text: TextValue): JSX.Element {
  if (step.kind === "memory") {
    const change = step.change;
    return (
      <span class="agent-step-memory" data-action={change.action}>
        <span class="agent-step-memory-action">{text.t(MEMORY_ACTION_LABEL[change.action])}</span>
        <Show when={change.previousText}>
          {(previous) => (
            <s class="agent-step-memory-previous" dir="auto">
              {previous()}
            </s>
          )}
        </Show>
        {change.action === "forgotten" ? <s dir="auto">{change.text}</s> : <span dir="auto">{change.text}</span>}
      </span>
    );
  }
  if (step.kind === "note") {
    return (
      <span class="agent-step-note">
        <span class="agent-step-note-word">{text.t("chat.row.givenToAgent")}</span>
        <Show when={step.text.trim()}>
          <span class="agent-step-note-text" dir="auto">
            {step.text}
          </span>
        </Show>
      </span>
    );
  }
  if (step.kind === "thinking") {
    return (
      <span class="agent-step-text" dir="auto">
        {step.text}
      </span>
    );
  }
  return <span class="agent-step-text">{text.sourceText(step.text)}</span>;
}

function FailedStep(props: { text: string; error: string | undefined }) {
  const { t } = useText();
  const outputId = createUniqueId();
  const [open, setOpen] = createSignal(false);
  const expanded = () => (open() ? "true" : "false");
  const controls = () => (open() ? outputId : undefined);
  const label = () => t(open() ? "chat.steps.hideError" : "chat.steps.showError");
  return (
    <div class="agent-step-failed">
      <span class="agent-step-text">{props.text}</span>
      <Button
        type="button"
        variant="ghost"
        class="agent-step-error-toggle"
        aria-expanded={expanded()}
        aria-controls={controls()}
        onClick={() => setOpen(!open())}
      >
        <ChevronRight class="agent-steps-chevron" aria-hidden="true" />
        {label()}
      </Button>
      <Show when={open()}>
        <pre id={outputId} class="agent-step-error" dir="auto">
          {props.error}
        </pre>
      </Show>
    </div>
  );
}

function StepIcon(props: { step: AgentStep; newest: boolean; arrives: boolean }) {
  const kind = (): ActivityIconKind => {
    if (props.step.kind === "thinking") return "think";
    if (props.step.kind !== "progress") return "memory";
    return props.step.error ? "failed" : (props.step.activity ?? "app");
  };
  const ended = () => props.step.kind === "progress" && props.step.endedAt !== undefined;
  const state = () => {
    if (kind() === "memory" && props.step.kind !== "progress") return props.arrives ? "once" : "rest";
    return props.newest && !ended() ? "run" : "rest";
  };
  return <ActivityIcon kind={kind()} state={state()} class="agent-step-icon" />;
}

export function countToolSteps(steps: readonly AgentStep[]): number {
  return steps.filter((step) => step.kind === "progress" && step.activity && step.activity !== "failed").length;
}

export function workSummary(steps: readonly AgentStep[], text: TextValue): string | null {
  const tools = countToolSteps(steps) || steps.filter((step) => step.kind === "progress").length;
  if (tools > 0) return text.t("chat.steps.count", { count: tools });
  const thoughts = steps.filter((step) => step.kind === "thinking").length;
  return thoughts > 0 ? text.t("chat.steps.thoughts", { count: thoughts }) : null;
}

export function memorySummary(steps: readonly AgentStep[], text: TextValue): string | null {
  const changes = steps.flatMap((step) => (step.kind === "memory" ? [step.change] : []));
  if (changes.length === 0) {
    const summary = steps.find((step) => step.kind === "memory-summary");
    return summary ? text.sourceText(summary.text) : null;
  }
  const counts = countConversationMemoryChanges(changes);
  const parts = [
    counts.saved ? text.t("chat.steps.memorySaved", { count: counts.saved }) : null,
    counts.updated ? text.t("chat.steps.memoryUpdated", { count: counts.updated }) : null,
    counts.forgotten ? text.t("chat.steps.memoryForgotten", { count: counts.forgotten }) : null,
    counts.notChanged ? text.t("chat.steps.memoryNotChanged", { count: counts.notChanged }) : null,
  ];
  return text.t("chat.steps.memory", { changes: text.format.list(parts.filter((part) => part !== null)) });
}

export interface AgentStepsTrace {
  spans: () => readonly TraceSpan[];
  keyboard: TraceKeyboard;
  canSelectSpan?: (id: string) => boolean;
  onSelectSpan?: (id: string) => void;
}

export interface AgentStepsFacts {
  durationMs: number;
  failed: number;
}

interface AgentStepsProps {
  steps: readonly AgentStep[];
  defaultOpen: boolean;
  trace?: AgentStepsTrace | undefined;
  list?: boolean | undefined;
}

export interface AgentStepsView {
  panelId: string;
  open: () => boolean;
  toggle: () => void;
  openTrace: () => void;
  panel: (props: { live: boolean }) => JSX.Element;
}

export function createAgentStepsView(props: AgentStepsProps): AgentStepsView {
  const panelId = createUniqueId();
  const [choice, setChoice] = createSignal<boolean>();
  const [traceOpenedAt, setTraceOpenedAt] = createSignal<number | null>(null);
  const [traceUsed, setTraceUsed] = createSignal(false);
  const [focus, setFocus] = createSignal<{ id: string } | null>(null);
  const open = () => props.list !== false && props.steps.length > 0 && (choice() ?? props.defaultOpen);
  const isStep = (id: string) => props.steps.some((step) => step.id === id);
  const canSelectSpan = (id: string) =>
    (props.list !== false && isStep(id)) || (props.trace?.canSelectSpan?.(id) ?? false);
  const selectSpan = (id: string) => {
    setTraceOpenedAt(null);
    if (!isStep(id)) {
      props.trace?.onSelectSpan?.(id);
      return;
    }
    setChoice(true);
    setFocus({ id });
  };
  return {
    panelId,
    open,
    toggle: () => {
      setFocus(null);
      setChoice(!open());
    },
    openTrace: () => {
      setTraceUsed(true);
      setTraceOpenedAt(Date.now());
    },
    panel: (own) => (
      <>
        <Show when={traceUsed() && props.trace}>
          {(trace) => {
            const spans = createMemo(() => trace().spans());
            return (
              <TraceWaterfallDialog
                open={traceOpenedAt() !== null}
                onOpenChange={(next) => {
                  if (!next) setTraceOpenedAt(null);
                }}
                spans={spans()}
                now={traceOpenedAt() ?? 0}
                keyboard={trace().keyboard}
                canSelectSpan={canSelectSpan}
                onSelectSpan={selectSpan}
              />
            );
          }}
        </Show>
        <Show when={open()}>
          <div class="agent-steps-panel">
            <AgentStepList id={panelId} steps={props.steps} live={own.live} focus={focus()} />
          </div>
        </Show>
      </>
    ),
  };
}

export function AgentStepsDisclosure(props: AgentStepsProps & { facts?: AgentStepsFacts | undefined }) {
  const text = useText();
  const duration = useDuration();
  const turnTime = (ms: number) => duration(Math.round(ms / 1_000) * 1_000);
  const view = createAgentStepsView(props);
  const summary = () => [workSummary(props.steps, text), memorySummary(props.steps, text)].filter(Boolean).join(" · ");
  const opensTrace = () => props.trace !== undefined && !view.open();
  const expanded = () => {
    if (opensTrace()) return undefined;
    return view.open() ? "true" : "false";
  };
  const controls = () => (view.open() ? view.panelId : undefined);
  const popup = () => (opensTrace() ? "dialog" : undefined);
  return (
    <div class="agent-steps" data-open={view.open() ? "" : undefined}>
      <Button
        type="button"
        variant="ghost"
        class="agent-steps-header"
        aria-expanded={expanded()}
        aria-controls={controls()}
        aria-haspopup={popup()}
        onClick={() => (opensTrace() ? view.openTrace() : view.toggle())}
      >
        <span class="agent-steps-summary">{summary()}</span>
        <Show when={props.facts}>
          {(facts) => (
            <>
              <Show when={facts().failed > 0}>
                <Badge class="agent-steps-failed">{text.t("chat.steps.failed", { count: facts().failed })}</Badge>
              </Show>
              <span class="agent-steps-duration">{turnTime(facts().durationMs)}</span>
            </>
          )}
        </Show>
        <ChevronRight class="agent-steps-chevron" aria-hidden="true" />
      </Button>
      <view.panel live={false} />
    </div>
  );
}
