import type { AppTextKey } from "@dani-dex/i18n";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, createUniqueId, Show } from "solid-js";
import { ACTIVITY_ICON_WORDS, ActivityIcon, type ActivityIconKind } from "../../activity-icon";
import { Button } from "../../button";
import type { AgentProfile } from "../../data";
import { ChevronDown } from "../../icons";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { type AgentStep, AgentStepList } from "./AgentSteps";
import { useDuration } from "./Subagents";

const AGENT_ACTIVITY_LABELS = [
  "Working on it…",
  "Thinking it through…",
  "Connecting the dots…",
  "Checking the details…",
  "Putting the answer together…",
  "Making sense of it…",
  "One step at a time…",
  "Tiny gears are turning…",
  "Consulting the inner council…",
  "Cooking up something useful…",
] as const;

const FACTUAL_ACTIVITY_LABELS = AGENT_ACTIVITY_LABELS.slice(0, 7);
const PLAYFUL_ACTIVITY_LABELS = AGENT_ACTIVITY_LABELS.slice(7);

type AgentActivityLabel = (typeof AGENT_ACTIVITY_LABELS)[number];

const AGENT_ACTIVITY_LABEL_KEYS = {
  "Working on it…": "chat.activity.workingOnIt",
  "Thinking it through…": "chat.activity.thinking",
  "Connecting the dots…": "chat.activity.connectingDots",
  "Checking the details…": "chat.activity.checkingDetails",
  "Putting the answer together…": "chat.activity.puttingTogether",
  "Making sense of it…": "chat.activity.makingSense",
  "One step at a time…": "chat.activity.oneStep",
  "Tiny gears are turning…": "chat.activity.tinyGears",
  "Consulting the inner council…": "chat.activity.innerCouncil",
  "Cooking up something useful…": "chat.activity.cookingUp",
} as const satisfies Record<AgentActivityLabel, AppTextKey>;

export function agentActivityLabelKey(label: AgentActivityLabel): AppTextKey {
  return AGENT_ACTIVITY_LABEL_KEYS[label];
}

export function nextAgentActivityLabel(
  previous?: AgentActivityLabel,
  random: () => number = Math.random,
): AgentActivityLabel {
  return pickActivityLabel(previous, random);
}

export interface AgentWork {
  state: "working" | "writing" | "waiting" | "done" | "failed" | "stopped" | "ended";
  kind: ActivityIconKind;
  steps: number;
  ms: number;
  notice?: string | undefined;
}

export function useWorkCount(): (steps: string, ms: number, length: "long" | "short") => string {
  const { t, format } = useText();
  const duration = useDuration();
  const longTime = (total: number) => {
    const part = (value: number, unit: "minute" | "second") =>
      value > 0 ? format.number(value, { style: "unit", unit, unitDisplay: "long" }) : null;
    return [part(Math.floor(total / 60), "minute"), part(total % 60, "second")].filter(Boolean).join(" ");
  };
  return (steps, ms, length) => {
    const total = Math.floor(ms / 1_000);
    const time = length === "long" ? longTime(total) : total > 0 ? duration(total * 1_000) : "";
    return steps && time ? t("chat.work.count", { steps, time }) : steps || time;
  };
}

export function AgentActivityIndicator(props: {
  agent: AgentProfile | undefined;
  work?: AgentWork | undefined;
  detail?: string | null | undefined;
  phase?: "active" | "exiting";
  since?: number;
  steps?: readonly AgentStep[] | undefined;
  stepsOpenByDefault?: boolean | undefined;
  waitingFor?: string | null | undefined;
  plain?: boolean | undefined;
}) {
  const { t } = useText();
  const workCount = useWorkCount();
  const kind = () => props.work?.kind ?? "think";
  const words = () => {
    const provider = props.waitingFor;
    if (provider) return t("chat.activity.waitingFor", { provider });
    if (props.detail) return props.detail;
    return t(props.work?.state === "writing" ? "chat.work.write" : ACTIVITY_ICON_WORDS[kind()]);
  };
  const statusLabel = () => {
    const name = props.agent?.name ?? t("chat.activity.agentFallback");
    const provider = props.waitingFor;
    return provider
      ? t("chat.activity.waitingStatus", { name, provider })
      : t("chat.activity.status", { name, label: words() });
  };
  const elapsedMs = createElapsed(() => (props.work || props.phase === "exiting" ? undefined : props.since));
  const count = (length: "long" | "short") => {
    const steps = props.work?.steps ?? 0;
    return workCount(steps > 0 ? t("chat.steps.count", { count: steps }) : "", props.work?.ms ?? elapsedMs(), length);
  };
  return (
    <div class="agent-activity-entry" data-state={props.phase ?? "active"} data-work={props.work?.state ?? "working"}>
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" aria-label={statusLabel()} />
      <AgentActivityBody
        steps={props.plain && !props.stepsOpenByDefault ? undefined : props.steps}
        stepsOpenByDefault={props.stepsOpenByDefault}
        live={props.phase !== "exiting"}
      >
        <AgentAvatar
          agent={props.agent}
          mood={props.waitingFor ? "connecting" : "working"}
          class="agent-activity-avatar"
        />
        <ActivityIcon
          kind={kind()}
          state={props.waitingFor || props.phase === "exiting" ? "rest" : "run"}
          size={20}
          class="agent-activity-icon"
        />
        <Show when={words()} keyed>
          {(text) => <span class="agent-activity-words">{text}</span>}
        </Show>
        <Show when={count("long")}>
          {(text) => (
            <>
              <span class="agent-activity-count">{text()}</span>
              <span class="agent-activity-count agent-activity-count-short">{count("short")}</span>
            </>
          )}
        </Show>
      </AgentActivityBody>
    </div>
  );
}

export function AgentActivityBody(props: {
  class?: string;
  steps?: readonly AgentStep[] | undefined;
  stepsOpenByDefault?: boolean | undefined;
  live: boolean;
  children: JSX.Element;
}) {
  const { t } = useText();
  const stepsId = createUniqueId();
  const [stepsChoice, setStepsChoice] = createSignal<boolean>();
  const hasSteps = () => (props.steps?.length ?? 0) > 0;
  const stepsOpen = () => hasSteps() && (stepsChoice() ?? props.stepsOpenByDefault === true);
  createEffect(hasSteps, (has) => {
    if (!has) setStepsChoice(undefined);
  });
  return (
    <div class="agent-activity-body">
      <section
        class={props.class ? `agent-activity-content ${props.class}` : "agent-activity-content"}
        aria-label={t("chat.activity.current")}
      >
        {props.children}
        <Show when={hasSteps()}>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            class="agent-steps-toggle"
            aria-expanded={stepsOpen() ? "true" : "false"}
            aria-controls={stepsOpen() ? stepsId : undefined}
            aria-label={stepsOpen() ? t("chat.steps.hide") : t("chat.steps.show")}
            onClick={() => setStepsChoice(!stepsOpen())}
          >
            <ChevronDown class="agent-steps-chevron" aria-hidden="true" />
          </Button>
        </Show>
      </section>
      <Show when={stepsOpen()}>
        <div class="agent-activity-steps">
          <AgentStepList id={stepsId} steps={props.steps ?? []} live={props.live} />
        </div>
      </Show>
    </div>
  );
}

export function createElapsed(since: () => number | undefined) {
  const [now, setNow] = createSignal(Date.now());
  createEffect(
    () => since(),
    (from) => {
      if (from === undefined) return;
      setNow(Date.now());
      const clock = window.setInterval(() => setNow(Date.now()), 1_000);
      return () => window.clearInterval(clock);
    },
  );
  return createMemo(() => {
    const from = since();
    return from === undefined ? 0 : Math.max(0, now() - from);
  });
}

function pickDifferent<T>(items: readonly T[], previous: T | undefined, random: () => number): T {
  const choices = previous === undefined ? items : items.filter((item) => item !== previous);
  const value = random();
  const normalized = Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.999_999) : 0;
  const selected = choices[Math.floor(normalized * choices.length)];
  if (selected === undefined) throw new Error("Agent activity options are empty.");
  return selected;
}

function pickActivityLabel(previous: AgentActivityLabel | undefined, random: () => number): AgentActivityLabel {
  const tone = random();
  const pool = Number.isFinite(tone) && tone >= 0.7 ? PLAYFUL_ACTIVITY_LABELS : FACTUAL_ACTIVITY_LABELS;
  return pickDifferent(pool, previous, random);
}
