import {
  type RunningJob,
  type RunningWork,
  type WorkAnswer,
  type WorkChoice,
  type WorkPlace,
  type WorkRequest,
  workPlaceKey,
} from "@dani-dex/team-client/running-work";
import { Button, Hash, Popover, Workflow } from "@dani-dex/ui";
import { ContentExitMotion } from "@dani-dex/ui/menu-motion";
import { Progress } from "@dani-dex/ui/progress";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch } from "solid-js";
import { ACTIVITY_ICON_WORDS, ActivityIcon } from "../../activity-icon";
import type { AgentProfile } from "../../data";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { createClock, useDuration } from "../conversation/Subagents";
import { SidebarWaitIcon } from "./SidebarAgentIndicator";
import { SIDEBAR_WAIT_TITLE } from "./sidebar-filtering";
import type { RunningJobFacts, SidebarRunningNow } from "./sidebar-types";

const JOB_END_MS = 1_000;
const UNDO_MS = 3_000;

function createSteadyWork(work: () => RunningWork): () => RunningWork {
  const endedAt = new Map<string, number>();
  const [checks, setChecks] = createSignal(0);
  let shown: RunningJob[] = [];
  const steady = createMemo(() => {
    checks();
    const next = work();
    const now = Date.now();
    const live = new Set(next.jobs.map((job) => job.key));
    const waits = new Set(next.requests.map((request) => workPlaceKey(request.place)));
    const jobs = [...next.jobs];
    for (const key of live) endedAt.delete(key);
    for (const [index, job] of shown.entries()) {
      if (live.has(job.key) || waits.has(job.key)) continue;
      const since = endedAt.get(job.key) ?? now;
      if (now - since < JOB_END_MS) {
        endedAt.set(job.key, since);
        jobs.splice(Math.min(index, jobs.length), 0, job);
      } else endedAt.delete(job.key);
    }
    shown = jobs;
    return { ...next, jobs, ending: jobs.length > next.jobs.length };
  });
  createEffect(steady, ({ ending }) => {
    if (!ending) return;
    const timer = window.setTimeout(() => setChecks((count) => count + 1), JOB_END_MS);
    return () => window.clearTimeout(timer);
  });
  return steady;
}

interface HeldAnswer {
  answer: WorkAnswer;
  state: "held" | "sending" | "failed";
}

function createHeldAnswers(
  requests: () => readonly WorkRequest[],
  send: (request: WorkRequest, answer: WorkAnswer) => Promise<boolean>,
) {
  const [held, setHeld] = createSignal<Readonly<Record<string, HeldAnswer>>>({});
  const waiting = new Map<string, { request: WorkRequest; answer: WorkAnswer; timer: number }>();

  const drop = (keys: readonly string[]) => {
    for (const key of keys) {
      window.clearTimeout(waiting.get(key)?.timer);
      waiting.delete(key);
    }
    setHeld((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !keys.includes(key))));
  };
  const deliver = (key: string) => {
    const entry = waiting.get(key);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    waiting.delete(key);
    const mark = (state: HeldAnswer["state"]) =>
      setHeld((current) => ({ ...current, [key]: { answer: entry.answer, state } }));
    mark("sending");
    void send(entry.request, entry.answer).then(
      (sent) => {
        if (!sent) mark("failed");
      },
      () => mark("failed"),
    );
  };
  const flush = () => {
    for (const key of [...waiting.keys()]) deliver(key);
  };

  createEffect(
    () => new Set(requests().map((request) => request.key)),
    (open) => {
      const gone = [...waiting.keys()].filter((key) => !open.has(key));
      if (gone.length > 0) drop(gone);
      setHeld((current) => {
        const kept = Object.entries(current).filter(([key]) => open.has(key));
        return kept.length === Object.keys(current).length ? current : Object.fromEntries(kept);
      });
    },
  );
  onSettled(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      for (const { timer } of waiting.values()) window.clearTimeout(timer);
    };
  });

  return {
    of: (key: string) => held()[key],
    hold: (request: WorkRequest, answer: WorkAnswer) => {
      const { key } = request;
      window.clearTimeout(waiting.get(key)?.timer);
      waiting.set(key, { request, answer, timer: window.setTimeout(() => deliver(key), UNDO_MS) });
      setHeld((current) => ({ ...current, [key]: { answer, state: "held" } }));
    },
    undo: (key: string) => drop([key]),
    flush,
  };
}

export function RunningNow(props: {
  running: SidebarRunningNow;
  agents: readonly AgentProfile[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useText();
  const work = createSteadyWork(() => props.running.work);
  const answers = createHeldAnswers(
    () => props.running.work.requests,
    (request, answer) => props.running.onAnswer(request, answer),
  );
  const jobCount = () => work().jobs.reduce((count, job) => count + job.tasks, 0);
  const requestCount = () => work().requests.length;
  const runningWords = () => t("sidebar.runningNow.running", { count: jobCount() });
  const waitingWords = () =>
    t(work().more ? "sidebar.runningNow.needsYouMore" : "sidebar.runningNow.needsYou", { count: requestCount() });
  const summary = () => {
    if (jobCount() > 0 && requestCount() > 0)
      return t("sidebar.runningNow.both", { running: runningWords(), waiting: waitingWords() });
    if (requestCount() > 0) return waitingWords();
    return jobCount() > 0 ? runningWords() : t("sidebar.runningNow.nothing");
  };
  const show = (next: boolean) => {
    props.onOpenChange(next);
    if (!next) answers.flush();
  };
  const openPlace = (place: WorkPlace) => {
    show(false);
    props.running.onOpen(place);
  };
  let panel: HTMLElement | undefined;
  return (
    <Show when={props.open || jobCount() + requestCount() > 0}>
      <div class="sidebar-running-now" data-both={jobCount() > 0 && requestCount() > 0 ? "" : undefined}>
        <Popover.Root open={props.open} onOpenChange={show} placement="bottom-start" gutter={6}>
          <Popover.Trigger class="sidebar-running-now-pill no-drag" aria-label={summary()} title={summary()}>
            <Show when={jobCount() > 0}>
              <span class="sidebar-running-now-part" aria-hidden="true">
                <ActivityIcon kind="think" class="sidebar-running-now-icon" />
                <span class="sidebar-running-now-number">{jobCount()}</span>
                <span class="sidebar-running-now-words">{runningWords()}</span>
              </span>
            </Show>
            <Show when={requestCount() > 0}>
              <span class="sidebar-running-now-part" data-waiting="" aria-hidden="true">
                <span class="sidebar-running-now-number">
                  {requestCount()}
                  {work().more ? "+" : ""}
                </span>
                <span class="sidebar-running-now-words">{waitingWords()}</span>
              </span>
            </Show>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              ref={(element) => (panel = element)}
              class="ui-popover-menu-surface sidebar-running-now-panel"
            >
              <ContentExitMotion panel={() => panel} />
              <Popover.Title class="sidebar-running-now-title">{summary()}</Popover.Title>
              <div class="sidebar-running-now-lists">
                <Show when={requestCount() > 0}>
                  <section aria-label={t("sidebar.waiting.requests", { count: requestCount() })}>
                    <h3 class="sidebar-running-now-heading">{t("sidebar.waiting.title")}</h3>
                    <ul class="sidebar-running-now-list">
                      <For each={work().requests} keyed={(request) => request.key}>
                        {(request) => (
                          <RequestRow
                            request={request()}
                            agents={props.agents}
                            held={answers.of(request().key)}
                            onAnswer={(answer) => answers.hold(request(), answer)}
                            onUndo={() => answers.undo(request().key)}
                            onOpen={() => openPlace(request().place)}
                          />
                        )}
                      </For>
                    </ul>
                  </section>
                </Show>
                <Show when={jobCount() > 0}>
                  <section aria-label={runningWords()}>
                    <h3 class="sidebar-running-now-heading">{t("sidebar.runningNow.title")}</h3>
                    <ul class="sidebar-running-now-list">
                      <For each={work().jobs} keyed={(job) => job.key}>
                        {(job) => (
                          <JobRow
                            job={job()}
                            facts={props.running.facts(job())}
                            agents={props.agents}
                            onOpen={() => openPlace(job().place)}
                          />
                        )}
                      </For>
                    </ul>
                  </section>
                </Show>
              </div>
              <Show when={props.running.onSeeAll}>
                {(seeAll) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    class="sidebar-running-now-all"
                    onClick={() => {
                      show(false);
                      seeAll()();
                    }}
                  >
                    {t("sidebar.runningNow.seeAll")}
                  </Button>
                )}
              </Show>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </Show>
  );
}

export function PlaceRow(props: {
  place: WorkPlace;
  agents: readonly AgentProfile[];
  decide?: boolean | undefined;
  onOpen: () => void;
  children: JSX.Element;
  below?: JSX.Element;
}) {
  const { t } = useText();
  const agent = () => props.agents.find((candidate) => candidate.id === props.place.agentId);
  const name = () => {
    const place = props.place;
    return place.kind === "channel" || place.kind === "workflow"
      ? place.title
      : (agent()?.name ?? t("chat.activity.agentFallback"));
  };
  const part = () => {
    const place = props.place;
    if (place.kind === "thread") return place.title;
    return place.kind === "channel" ? agent()?.name : undefined;
  };
  return (
    <li class="sidebar-running-now-row">
      <span class="sidebar-running-now-face" aria-hidden="true">
        <Switch>
          <Match when={props.place.kind === "workflow"}>
            <Workflow />
          </Match>
          <Match when={agent()}>{(current) => <AgentAvatar agent={current()} motion="idle" />}</Match>
          <Match when={props.place.kind === "channel"}>
            <Hash />
          </Match>
        </Switch>
      </span>
      <div class="sidebar-running-now-copy">
        <span class="sidebar-running-now-name">
          <strong dir="auto">{name()}</strong>
          <Show when={part()}>{(text) => <span dir="auto">{text()}</span>}</Show>
        </span>
        {props.children}
      </div>
      <Button
        variant="secondary"
        size="xs"
        type="button"
        aria-label={t(props.decide ? "sidebar.away.decideOn" : "sidebar.runningNow.open", { name: part() ?? name() })}
        onClick={() => props.onOpen()}
      >
        {t(props.decide ? "sidebar.away.decide" : "common.open")}
      </Button>
      {props.below}
    </li>
  );
}

function RequestRow(props: {
  request: WorkRequest;
  agents: readonly AgentProfile[];
  held: HeldAnswer | undefined;
  onAnswer: (answer: WorkAnswer) => void;
  onUndo: () => void;
  onOpen: () => void;
}) {
  const { t, sourceText } = useText();
  const given = () => (props.held && props.held.state !== "failed" ? props.held : undefined);
  const detail = () => {
    const { detail: text, choice } = props.request;
    return text && !(choice?.kind === "command" && choice.command === text) ? sourceText(text) : undefined;
  };
  return (
    <PlaceRow
      place={props.request.place}
      agents={props.agents}
      onOpen={props.onOpen}
      below={
        <Show when={props.request.choice}>
          {(choice) => (
            <div class="sidebar-running-now-answer">
              <Show
                when={given()}
                fallback={
                  <>
                    <AnswerChoice choice={choice()} onAnswer={props.onAnswer} />
                    <Show when={props.held}>
                      <p class="sidebar-running-now-error" role="alert">
                        {t("uiBlock.error.answerFailed")}
                      </p>
                    </Show>
                  </>
                }
              >
                {(current) => <GivenAnswer held={current()} onUndo={props.onUndo} />}
              </Show>
            </div>
          )}
        </Show>
      }
    >
      <span class="sidebar-running-now-state" data-waiting="">
        <SidebarWaitIcon reason={props.request.reason} />
        {t(SIDEBAR_WAIT_TITLE[props.request.reason])}
      </span>
      <Show when={detail()}>
        {(text) => (
          <span class="sidebar-running-now-detail" dir="auto">
            {text()}
          </span>
        )}
      </Show>
    </PlaceRow>
  );
}

function AnswerChoice(props: { choice: WorkChoice; onAnswer: (answer: WorkAnswer) => void }) {
  const { t } = useText();
  const command = () => (props.choice.kind === "command" ? props.choice : undefined);
  const options = () => (props.choice.kind === "options" ? props.choice : undefined);
  return (
    <>
      <Show when={command()}>
        {(asked) => (
          <>
            <div class="sidebar-running-now-command">
              <Show when={asked().folder}>{(folder) => <span dir="ltr">{folder()}</span>}</Show>
              <code dir="ltr">{asked().command}</code>
            </div>
            <div class="sidebar-running-now-buttons">
              <Button
                variant="secondary"
                size="xs"
                type="button"
                onClick={() => props.onAnswer({ kind: "approval", decision: "decline" })}
              >
                {t("prompt.approval.deny")}
              </Button>
              <Button size="xs" type="button" onClick={() => props.onAnswer({ kind: "approval", decision: "accept" })}>
                {t("prompt.approval.allow")}
              </Button>
            </div>
          </>
        )}
      </Show>
      <Show when={options()}>
        {(asked) => (
          <div class="sidebar-running-now-buttons">
            <For each={asked().labels}>
              {(label) => (
                <Button
                  variant="secondary"
                  size="xs"
                  type="button"
                  class="sidebar-running-now-option"
                  title={label}
                  onClick={() => props.onAnswer({ kind: "option", questionId: asked().questionId, label })}
                >
                  <span dir="auto">{label}</span>
                </Button>
              )}
            </For>
          </div>
        )}
      </Show>
    </>
  );
}

function GivenAnswer(props: { held: HeldAnswer; onUndo: () => void }) {
  const { t } = useText();
  let undo: HTMLButtonElement | undefined;
  const words = () => {
    const { answer } = props.held;
    if (answer.kind === "option") return t("sidebar.runningNow.answered", { answer: answer.label });
    return t(answer.decision === "accept" ? "sidebar.runningNow.allowed" : "sidebar.runningNow.denied");
  };
  onSettled(() => undo?.focus());
  return (
    <div class="sidebar-running-now-given">
      <span role="status">{words()}</span>
      <Show when={props.held.state === "held"}>
        <Button ref={undo} variant="ghost" size="xs" type="button" onClick={() => props.onUndo()}>
          {t("sidebar.runningNow.undo")}
        </Button>
      </Show>
    </div>
  );
}

function JobRow(props: {
  job: RunningJob;
  facts: RunningJobFacts;
  agents: readonly AgentProfile[];
  onOpen: () => void;
}) {
  const { t, sourceText } = useText();
  const duration = useDuration();
  const facts = createMemo(() => props.facts);
  const now = createClock(() => facts().startedAt !== undefined);
  const words = () => {
    switch (props.job.source) {
      case "turn":
        return t(ACTIVITY_ICON_WORDS[facts().activity]);
      case "thread":
        return sourceText(facts().progress ?? "") || t("sidebar.runningNow.working");
      case "helpers":
        return t("sidebar.runningNow.helpers");
      case "background":
        return t("chat.activity.backgroundWork");
      case "channel":
        return t("sidebar.runningNow.channelTasks", { count: props.job.tasks });
    }
  };
  const count = () => {
    const { steps, startedAt } = facts();
    const stepWords = steps ? t("chat.steps.count", { count: steps }) : "";
    const time = startedAt === undefined ? "" : duration(now() - startedAt);
    return stepWords && time ? t("chat.work.count", { steps: stepWords, time }) : stepWords || time;
  };
  return (
    <PlaceRow
      place={props.job.place}
      agents={props.agents}
      onOpen={props.onOpen}
      below={
        <Show when={facts().plan}>
          {(plan) => {
            const label = () => t("chat.taskList.summary", { done: plan().done, total: plan().total });
            return (
              <div class="sidebar-running-now-plan">
                <Progress value={plan().done} minValue={0} maxValue={plan().total} aria-label={label()} />
                <span aria-hidden="true">{label()}</span>
              </div>
            );
          }}
        </Show>
      }
    >
      <span class="sidebar-running-now-state">
        <ActivityIcon kind={facts().activity} />
        <span class="sidebar-running-now-doing" dir="auto">
          {words()}
        </span>
      </span>
      <Show when={count()}>{(text) => <span class="sidebar-running-now-count">{text()}</span>}</Show>
    </PlaceRow>
  );
}
