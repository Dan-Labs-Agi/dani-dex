import { expandAttachmentReferences } from "@dani-dex/contracts/attachment-references";
import { expandChatTagReferences } from "@dani-dex/contracts/chat-tag-references";
import { analyticsTokens, type ConversationTurnTrace, type QueueSnapshot } from "@dani-dex/contracts/ipc";
import type { ActivityIconKind } from "@dani-dex/ui/activity-icon";
import type { AgentMessage } from "@dani-dex/ui/data";
import type { AgentWork } from "@dani-dex/ui/features/conversation/AgentActivity";
import { type AgentStep, type AgentStepsFacts, countToolSteps } from "@dani-dex/ui/features/conversation/AgentSteps";
import { silentAgentAnswer } from "@dani-dex/ui/features/conversation/new-message-tally";
import type { TraceSpan } from "@dani-dex/ui/features/conversation/TraceWaterfall";
import { createEffect, createMemo, createSignal } from "solid-js";
import { activityIcon, type TurnEnd, type TurnStepLine, type TurnStepLines } from "./turn-step-lines";

const NO_STEPS: AgentStep[] = [];
const noteArrivals = new Map<string, number>();

export const SUBAGENT_SPAN_PREFIX = "subagent:";
const REPLY_SPAN_PREFIX = "reply:";

function sameSteps(left: readonly AgentStep[], right: readonly AgentStep[]): boolean {
  return (
    left.length === right.length &&
    left.every((step, index) => {
      const other = right[index];
      if (other?.id !== step.id || other.kind !== step.kind) return false;
      if (step.kind === "memory" && other.kind === "memory" && other.change.action !== step.change.action) return false;
      if (step.kind === "progress" && other.kind === "progress") {
        if (other.error !== step.error || other.activity !== step.activity || other.endedAt !== step.endedAt)
          return false;
      }
      return stepText(other) === stepText(step);
    })
  );
}

function stepText(step: AgentStep): string {
  return step.kind === "memory" ? step.change.text : step.text;
}

function thoughtTitle(text: string): string {
  const line = text.trim().split("\n", 1)[0] ?? "";
  return line
    .replace(/^#+\s*/, "")
    .replaceAll("**", "")
    .slice(0, 120);
}

interface TraceLabels {
  agent: string;
  thinking: string;
  answer: string;
  progress: (text: string) => string;
  message: (names: string) => string;
  subagent: (title: string) => string;
  reply: string;
  agentNames: (ids: readonly string[]) => string;
}

type TimedStep = { step: AgentStep; at: number; windowClock?: boolean };

export function lineStep({ id, text, activity, endedAt, error }: TurnStepLine): AgentStep {
  return { id, kind: "progress", text, activity, endedAt, error };
}

function traceStepActivity(step: ConversationTurnTrace["steps"][number]): ActivityIconKind {
  const icon = activityIcon(step.activity);
  if (icon) return icon;
  if (step.command) return "run";
  return step.recipientAgentIds?.length ? "helper" : "app";
}

function storedSpans(
  trace: ConversationTurnTrace,
  timed: readonly TimedStep[],
  turnEnd: number,
  subagentTitles: ReadonlyMap<string, string>,
  labels: TraceLabels,
): TraceSpan[] {
  const thoughts = new Map<string, string>();
  const lines: AgentStep[] = [];
  for (const { step } of timed) {
    if (step.kind === "thinking") thoughts.set(step.id, step.text);
    else if (step.kind === "progress") lines.push(step);
  }
  const spans: TraceSpan[] = [];
  const traceStart = Date.parse(trace.startedAt);
  let previousEnd = Number.isFinite(traceStart) ? traceStart : Number.NEGATIVE_INFINITY;
  for (const step of trace.steps) {
    const started = Date.parse(step.startedAt);
    if (!Number.isFinite(started)) continue;
    const ended = Date.parse(step.endedAt ?? "");
    const end = Math.max(started, Number.isFinite(ended) ? ended : turnEnd);
    const whole = step.kind !== "tool" && end === started;
    const start = whole && Number.isFinite(previousEnd) ? Math.min(previousEnd, started) : started;
    previousEnd = Math.max(previousEnd, end);
    const failed = step.failed === true;
    if (step.kind === "reasoning") {
      const title = thoughtTitle(thoughts.get(step.id) ?? "");
      spans.push({
        id: step.id,
        parentId: "turn",
        name: title || labels.thinking,
        kind: "model",
        icon: "thinking",
        failed,
        start,
        end,
      });
    } else if (step.kind === "tool") {
      const text = step.text ?? "";
      const line = lines.findIndex((candidate) => candidate.kind === "progress" && candidate.text === text);
      const id = line === -1 ? step.id : (lines.splice(line, 1)[0]?.id ?? step.id);
      const subagent = subagentTitles.get(step.id);
      const command = step.command?.trim().split("\n", 1)[0];
      const span: TraceSpan = { id, parentId: "turn", name: labels.progress(text), kind: "tool", failed, start, end };
      if (failed && step.error) span.error = step.error;
      if (step.recipientAgentIds?.length) {
        span.kind = "handoff";
        span.name = labels.message(labels.agentNames(step.recipientAgentIds));
      } else if (subagent !== undefined) {
        span.kind = "handoff";
        span.name = labels.subagent(subagent);
      } else if (command) {
        span.icon = "command";
        span.name = command;
      }
      spans.push(span);
    } else {
      spans.push({
        id: step.id,
        parentId: "turn",
        name: labels.answer,
        kind: "model",
        icon: "text",
        failed,
        start,
        end,
      });
    }
  }
  return spans;
}

function guessedSpans(timed: readonly TimedStep[], lastEnd: number, labels: TraceLabels): TraceSpan[] {
  const spans: TraceSpan[] = [];
  for (const [index, { step, at }] of timed.entries()) {
    const end = Math.max(at, timed[index + 1]?.at ?? lastEnd);
    if (step.kind === "thinking") {
      spans.push({
        id: step.id,
        parentId: "turn",
        name: thoughtTitle(step.text),
        kind: "model",
        icon: "thinking",
        start: at,
        end,
      });
    } else if (step.kind === "progress") {
      const span: TraceSpan = {
        id: step.id,
        parentId: "turn",
        name: labels.progress(step.text),
        kind: "tool",
        start: at,
        end,
      };
      if (step.error) {
        span.failed = true;
        span.error = step.error;
      }
      spans.push(span);
    }
  }
  return spans;
}

interface TurnMoment {
  waiting: boolean;
  writing: boolean;
  now: number;
}

const RESULT_SHOWN_MS = 1_500;

function turnWork(
  steps: readonly AgentStep[],
  startedAt: number | undefined,
  { waiting, writing, now }: TurnMoment,
): AgentWork {
  const counted = { steps: countToolSteps(steps), ms: startedAt === undefined ? 0 : Math.max(0, now - startedAt) };
  if (waiting) return { state: "waiting", kind: "wait", ...counted };
  const last = steps.findLast((step) => step.kind === "thinking" || step.kind === "progress");
  if (last?.kind === "progress" && last.activity !== "failed") {
    const { activity, endedAt, text } = last;
    if (activity && (endedAt === undefined || (!writing && now - endedAt < RESULT_SHOWN_MS)))
      return { state: "working", kind: activity, ...counted };
    if (!activity && endedAt === undefined && !writing)
      return { state: "working", kind: "app", notice: text, ...counted };
  }
  return writing ? { state: "writing", kind: "edit", ...counted } : { state: "working", kind: "think", ...counted };
}

function endedKinds(steps: readonly AgentStep[], turnEnded: boolean): ActivityIconKind[] {
  const progress = steps.filter((step) => step.kind === "progress");
  const kinds = progress.flatMap(({ activity, endedAt }, index) =>
    activity && activity !== "failed" && (turnEnded || endedAt !== undefined || index < progress.length - 1)
      ? [activity]
      : [],
  );
  return [...new Set(kinds)];
}

export function createWorkKinds(
  activeTurns: () => Record<string, string | null>,
  lines: () => TurnStepLines,
): () => Record<string, ActivityIconKind> {
  const [now, setNow] = createSignal(Date.now());
  const newest = createMemo(() => {
    const turns = lines();
    return Object.entries(activeTurns()).flatMap(([agentId, turnId]) => {
      const line = turnId ? turns[turnId]?.lines.at(-1) : undefined;
      return line ? [{ agentId, line }] : [];
    });
  });
  createEffect(
    () =>
      Math.min(
        ...newest()
          .map(({ line }) => resultEnd(line))
          .filter((end) => end > now()),
      ),
    (end) => {
      if (!Number.isFinite(end)) return;
      const timer = window.setTimeout(() => setNow(end), end - Date.now());
      return () => window.clearTimeout(timer);
    },
  );
  return createMemo(() =>
    Object.fromEntries(
      newest().map(({ agentId, line }) => [
        agentId,
        turnWork([lineStep(line)], undefined, { waiting: false, writing: false, now: now() }).kind,
      ]),
    ),
  );
}

function resultEnd(line: TurnStepLine): number {
  return (line.endedAt ?? Number.NEGATIVE_INFINITY) + RESULT_SHOWN_MS;
}

function messageEnd(message: AgentMessage): TurnEnd | undefined {
  const kind = message.kind ?? "text";
  if (message.author !== "agent" || message.exchange || message.imageGeneration || message.videoGeneration)
    return undefined;
  if (kind !== "text" && kind !== "thinking" && kind !== "plan") return undefined;
  if (message.status === "Failed") return "failed";
  return message.status === "Stopped" ? "stopped" : undefined;
}

export function isTurnAnswer(message: AgentMessage): boolean {
  return message.author === "agent" && message.kind === "text" && !silentAgentAnswer(message);
}

export function sentByPerson(message: AgentMessage): boolean {
  return message.author === "you" && !message.routine && !message.exchange;
}

function noteKey(turnId: string | undefined, noteId: string): string {
  return `${turnId}:${noteId}`;
}

function withNotes(timed: readonly TimedStep[], notes: readonly AgentMessage[]): TimedStep[] {
  const placed = [...timed];
  for (const note of notes) {
    const given = Date.parse(note.createdAt ?? "") || Number.POSITIVE_INFINITY;
    const arrived = noteArrivals.get(noteKey(note.turnId, note.id)) ?? given;
    let index = placed.findLastIndex(({ windowClock, at }) => windowClock && at <= arrived) + 1;
    for (let next = placed[index]; next && !next.windowClock && next.at <= given; next = placed[index]) index += 1;
    const text = expandAttachmentReferences(expandChatTagReferences(note.body));
    placed.splice(index, 0, { step: { id: note.id, kind: "note", text }, at: given });
  }
  return placed;
}

export function createTurnSteps(deps: {
  messages: () => readonly AgentMessage[];
  lines: () => TurnStepLines | undefined;
  activeTurnId: () => string | null | undefined;
  joinedQueue?: () => QueueSnapshot | undefined;
}) {
  const seenAt = new Map<string, number>();
  const lists = new Map<string, AgentStep[]>();
  let watched: { turns: ReadonlySet<string | null | undefined>; given: ReadonlySet<string> } | undefined;
  const sources = createMemo(() => {
    const thinking = new Map<string, AgentMessage>();
    const memory = new Map<string, AgentMessage>();
    const subagents = new Map<string, AgentMessage>();
    const answers = new Map<string, string>();
    const silent = new Set<string>();
    const answerTimes = new Map<string, string>();
    const startTimes = new Map<string, string>();
    const traces = new Map<string, ConversationTurnTrace>();
    const sent = new Map<string, AgentMessage[]>();
    const replies = new Map<string, AgentMessage[]>();
    const ends = new Map<string, TurnEnd>();
    const notes = new Map<string, AgentMessage[]>();
    const given = new Set<string>();
    const give = (turnId: string, noteId: string) => {
      const key = noteKey(turnId, noteId);
      if (watched?.turns.has(turnId) && !watched.given.has(key) && !given.has(key)) noteArrivals.set(key, Date.now());
      given.add(key);
    };
    const queue = deps.joinedQueue?.();
    for (const { id, turnId, status } of queue?.deliveries ?? []) if (turnId && status !== "queued") give(turnId, id);
    for (const message of deps.messages()) {
      const replyTo = message.exchange?.direction === "incoming" ? message.exchange.replyToMessageId : null;
      if (replyTo) replies.set(replyTo, [...(replies.get(replyTo) ?? []), message]);
      const turnId = message.turnId;
      if (!turnId) continue;
      if (message.exchange?.direction === "outgoing" && message.exchange.expectsReply !== false)
        sent.set(turnId, [...(sent.get(turnId) ?? []), message]);
      if (message.createdAt && !startTimes.has(turnId)) startTimes.set(turnId, message.createdAt);
      if (message.trace) traces.set(turnId, message.trace);
      const end = messageEnd(message);
      if (end) ends.set(turnId, end);
      if (message.steered && sentByPerson(message)) {
        notes.set(turnId, [...(notes.get(turnId) ?? []), message]);
        give(turnId, message.id);
      }
      if (message.kind === "thinking") thinking.set(turnId, message);
      else if (message.kind === "memory-changes") memory.set(turnId, message);
      else if (message.kind === "subagents") subagents.set(turnId, message);
      else if (isTurnAnswer(message) && !answers.has(turnId)) {
        answers.set(turnId, message.id);
        if (message.createdAt) answerTimes.set(turnId, message.createdAt);
      } else if (silentAgentAnswer(message)) silent.add(turnId);
    }
    const thoughtIds = new Set([...thinking.values()].flatMap((message) => message.itemIds ?? []));
    for (const id of seenAt.keys()) if (!thoughtIds.has(id)) seenAt.delete(id);
    const lines = deps.lines() ?? {};
    for (const turnId of lists.keys())
      if (!thinking.has(turnId) && !memory.has(turnId) && !lines[turnId] && !traces.has(turnId)) lists.delete(turnId);
    watched = queue && { turns: new Set([...startTimes.keys(), deps.activeTurnId()]), given };
    return {
      thinking,
      memory,
      subagents,
      answers,
      silent,
      answerTimes,
      startTimes,
      traces,
      sent,
      replies,
      ends,
      notes,
    };
  });

  function timedSteps(turnId: string): TimedStep[] {
    const { thinking } = sources();
    const now = Date.now();
    const thoughts = thinking.get(turnId);
    const timed: TimedStep[] = [];
    for (const [index, text] of (thoughts?.items ?? []).entries()) {
      if (!text.trim()) continue;
      const id = thoughts?.itemIds?.[index] ?? `${thoughts?.id}:${index}`;
      const written = Date.parse(thoughts?.itemCreatedAt?.[index] ?? "");
      const at = Number.isFinite(written) ? written : (seenAt.get(id) ?? now);
      seenAt.set(id, at);
      timed.push({ step: { id, kind: "thinking", text }, at });
    }
    const lines = deps.lines()?.[turnId]?.lines ?? [];
    for (const line of lines) timed.push({ step: lineStep(line), at: line.at, windowClock: true });
    if (lines.length === 0) {
      for (const step of sources().traces.get(turnId)?.steps ?? []) {
        const at = Date.parse(step.startedAt);
        if (step.kind !== "tool" || !step.text?.trim() || !Number.isFinite(at)) continue;
        timed.push({
          step: {
            id: `${turnId}:trace:${step.id}`,
            kind: "progress",
            text: step.text,
            activity: traceStepActivity(step),
            error: step.error,
          },
          at,
        });
      }
    }
    return timed.sort((left, right) => left.at - right.at);
  }

  function stepsOf(turnId: string | null | undefined): AgentStep[] {
    if (!turnId) return [];
    const { memory, notes } = sources();
    const timed = timedSteps(turnId);
    const changes = memory.get(turnId);
    const given = timed.length > 0 || changes ? (notes.get(turnId) ?? []) : [];
    const steps = withNotes(timed, given).map(({ step }) => step);
    if (changes?.memoryChanges) {
      for (const [index, change] of changes.memoryChanges.entries())
        steps.push({ id: `${changes.id}:${index}`, kind: "memory", change });
    } else if (changes) {
      steps.push({ id: changes.id, kind: "memory-summary", text: changes.body });
    }
    const previous = lists.get(turnId);
    if (previous && sameSteps(previous, steps)) return previous;
    lists.set(turnId, steps);
    return steps;
  }

  function turnBounds(turnId: string) {
    const { subagents, answerTimes, startTimes, traces } = sources();
    const timed = timedSteps(turnId);
    const stored = traces.get(turnId);
    const answerAt = Date.parse(answerTimes.get(turnId) ?? "");
    const startAt = Date.parse(startTimes.get(turnId) ?? "");
    const ran = (subagents.get(turnId)?.subagents ?? []).map((subagent) => ({
      subagent,
      start: Date.parse(subagent.startedAt),
      end: subagent.endedAt === null ? null : Date.parse(subagent.endedAt),
    }));
    const starts = [startAt, ...timed.map(({ at }) => at), ...ran.map(({ start }) => start)].filter(Number.isFinite);
    if (starts.length === 0) return undefined;
    const lastStepAt = timed.at(-1)?.at ?? Number.NaN;
    const ends = [answerAt, lastStepAt, ...ran.map(({ end }) => end ?? Number.NaN)].filter(Number.isFinite);
    const storedStart = Date.parse(stored?.startedAt ?? "");
    const storedEnd = Date.parse(stored?.endedAt ?? "");
    const turnStart = Number.isFinite(storedStart)
      ? Math.min(storedStart, ...starts.filter((at) => at !== startAt))
      : Math.min(...starts);
    const turnEnd = Math.max(turnStart, ...ends, ...(Number.isFinite(storedEnd) ? [storedEnd] : []));
    return { timed, stored, ran, answerAt, turnStart, turnEnd };
  }

  function endedWork(turnId: string): AgentWork {
    const { answers, ends } = sources();
    const { startedAt, endedAt, end } = deps.lines()?.[turnId] ?? {};
    const state = end ?? ends.get(turnId) ?? (answers.has(turnId) ? "done" : "ended");
    const timed = startedAt !== undefined && endedAt !== undefined;
    return {
      state,
      kind: state === "failed" || state === "stopped" ? "failed" : "done",
      steps: countToolSteps(stepsOf(turnId)),
      ms: timed ? endedAt - startedAt : (factsOf(turnId)?.durationMs ?? 0),
    };
  }

  function factsOf(turnId: string | undefined): AgentStepsFacts | undefined {
    const turn = turnId === undefined ? undefined : turnBounds(turnId);
    if (!turn) return undefined;
    const failedSteps = turn.stored?.steps.filter((step) => step.failed === true).length ?? 0;
    const failedSubagents = turn.ran.filter(({ subagent }) => subagent.status === "failed").length;
    return { durationMs: turn.turnEnd - turn.turnStart, failed: failedSteps + failedSubagents };
  }

  const turnOfAnswer = createMemo(() => {
    const active = deps.activeTurnId();
    const { answers, silent, thinking } = sources();
    const turns = new Map<string, string>();
    for (const [turnId, messageId] of answers) if (turnId !== active) turns.set(messageId, turnId);
    for (const [turnId, message] of thinking)
      if (turnId !== active && !answers.has(turnId) && !silent.has(turnId)) turns.set(message.id, turnId);
    return turns;
  });

  return {
    activeSteps: createMemo(() => {
      const turnId = deps.activeTurnId();
      return turnId && sources().answers.has(turnId) ? NO_STEPS : stepsOf(turnId);
    }),
    work(turnId: string, moment: TurnMoment | undefined): AgentWork {
      if (!moment) return endedWork(turnId);
      return turnWork(stepsOf(turnId), deps.lines()?.[turnId]?.startedAt ?? turnBounds(turnId)?.turnStart, moment);
    },
    workKinds(turnId: string, ended: boolean): ActivityIconKind[] {
      const kinds = endedKinds(stepsOf(turnId), ended);
      const known =
        deps.lines()?.[turnId]?.lines.length ||
        sources()
          .traces.get(turnId)
          ?.steps.some((step) => activityIcon(step.activity) === "app");
      return known ? kinds : kinds.filter((kind) => kind !== "app");
    },
    workingSteps(turnIds: readonly string[]): AgentStep[] {
      const { answers } = sources();
      const turns = turnIds.filter((turnId) => !answers.has(turnId));
      return turns.length === 0 ? NO_STEPS : turns.flatMap(stepsOf);
    },
    stepsAbove(messageId: string | undefined): AgentStep[] | undefined {
      const turnId = messageId === undefined ? undefined : turnOfAnswer().get(messageId);
      const steps = stepsOf(turnId);
      return steps.length > 0 ? steps : undefined;
    },
    factsAbove(messageId: string | undefined): AgentStepsFacts | undefined {
      return factsOf(messageId === undefined ? undefined : turnOfAnswer().get(messageId));
    },
    turnAbove(messageId: string | undefined): string | undefined {
      return messageId === undefined ? undefined : turnOfAnswer().get(messageId);
    },
    traceOf(turnId: string | undefined, labels: TraceLabels): TraceSpan[] {
      const turn = turnId === undefined ? undefined : turnBounds(turnId);
      if (!turnId || !turn) return [];
      const { sent, replies } = sources();
      const { timed, stored, ran, answerAt, turnStart, turnEnd } = turn;
      const spans: TraceSpan[] = [
        {
          id: "turn",
          parentId: null,
          name: labels.agent,
          kind: "model",
          icon: "agent",
          start: turnStart,
          end: turnEnd,
          ...(stored?.tokens === undefined
            ? {}
            : {
                tokens: analyticsTokens({ processedTokens: stored.tokens, cachedInput: stored.cachedInput ?? null }),
                ...(stored.cachedInput === undefined ? {} : { cachedInput: stored.cachedInput }),
              }),
          ...(typeof stored?.costUsd === "number" ? { costUsd: stored.costUsd } : {}),
        },
      ];
      const titles = new Map(ran.map(({ subagent }) => [subagent.id, subagent.title]));
      if (stored) spans.push(...storedSpans(stored, timed, turnEnd, titles, labels));
      else spans.push(...guessedSpans(timed, Number.isFinite(answerAt) ? answerAt : turnEnd, labels));
      for (const { subagent, start, end } of ran) {
        if (!Number.isFinite(start)) continue;
        const running = subagent.status === "running" && !stored;
        spans.push({
          id: `${SUBAGENT_SPAN_PREFIX}${subagent.id}`,
          parentId: "turn",
          name: subagent.title,
          ...(subagent.agentType ? { detail: subagent.agentType } : {}),
          kind: "model",
          icon: "agent",
          failed: subagent.status === "failed",
          start,
          end: end !== null && Number.isFinite(end) ? end : running ? null : turnEnd,
        });
      }
      for (const message of sent.get(turnId) ?? []) {
        const asked = Date.parse(message.createdAt ?? "");
        if (!message.exchange || !Number.isFinite(asked)) continue;
        for (const reply of replies.get(message.exchange.messageId) ?? []) {
          const answered = Date.parse(reply.createdAt ?? "");
          if (!reply.exchange || !Number.isFinite(answered)) continue;
          spans.push({
            id: `${REPLY_SPAN_PREFIX}${reply.id}`,
            parentId: "turn",
            name: labels.agentNames([reply.exchange.senderAgentId]),
            detail: labels.reply,
            kind: "waiting",
            icon: "agent",
            start: Math.min(asked, answered, turnEnd),
            end: Math.min(answered, turnEnd),
          });
        }
      }
      return spans;
    },
    stepsOfTurn(turnId: string | undefined): AgentStep[] {
      return stepsOf(turnId);
    },
  };
}
