import type { AgentModelId, AgentProviderRef, AgentReasoningEffort } from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import {
  agentActivityExitDelay,
  agentActivityExitDuration,
  agentActivityShowDelay,
} from "@dani-dex/ui/features/conversation/activity-timing";
import { currentText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js";
import { agentConversationKey } from "../conversation-keys";
import type { ConversationProps } from "../conversation-types";
import { isTurnAnswer } from "../turn-steps";

const PROVIDER_SILENT_AFTER_MS = 60_000;
const OFFLINE_SILENT_AFTER_MS = 5_000;

interface RenderedAgentActivity {
  activityId: string;
  agent: AgentProfile | undefined;
  detail: string | null;
  phase: "active" | "exiting";
}

export interface TurnRuntime {
  turnId: string;
  provider: AgentProviderRef;
  model: AgentModelId;
  reasoningEffort: AgentReasoningEffort;
  providerAccountId?: string | undefined;
}

interface ActivityStoreDeps {
  props: ConversationProps;
  activeDeliveries: () => Array<{ id: string; turnId?: string | null }>;
  turnRuntimes: Map<string, TurnRuntime>;
}

export function createActivityStore(deps: ActivityStoreDeps) {
  const [renderedAgentActivity, setRenderedAgentActivity] = createSignal<RenderedAgentActivity | null>(null);
  const [agentActivitySpaceReserved, setAgentActivitySpaceReserved] = createSignal(false);
  const streamingAgentMessage = createMemo(() => {
    for (let index = deps.props.messages.length - 1; index >= 0; index -= 1) {
      const message = deps.props.messages[index];
      if (message?.author === "agent" && message.streaming && message.kind !== "plan" && message.kind !== "subagents")
        return message;
    }
    return null;
  });
  const writingAnswer = () => {
    const message = streamingAgentMessage();
    return message !== null && isTurnAnswer(message) && message.body.trim() !== "";
  };
  const heldByOwnChannelWork = createMemo(() => {
    const hold = deps.props.queue?.hold;
    if (hold?.reason !== "channel-task" || hold.agentId !== deps.props.agent?.id) return null;
    return deps.props.activeTurnId ? null : hold;
  });
  const activeActivityId = createMemo(() => {
    const agentId = deps.props.agent?.id;
    if (!agentId) return null;
    const delivery = deps.activeDeliveries()[0];
    if (delivery) return `${agentId}:delivery:${delivery.id}`;
    if (deps.props.activeTurnId) return `${agentId}:turn:${deps.props.activeTurnId}`;
    const queue = deps.props.queue;
    if (queue?.welcome && queue.agentId === agentId) return `${agentId}:welcome`;
    const hold = heldByOwnChannelWork();
    if (hold) return `${agentId}:hold:${hold.channelId}`;
    const streamingMessage = streamingAgentMessage();
    if (!streamingMessage) return null;
    const current = untrack(renderedAgentActivity);
    if (current?.agent?.id === agentId) return current.activityId;
    return `${agentId}:message:${streamingMessage.id}`;
  });
  const activeActivityDetail = createMemo(() => {
    if (deps.props.prompt) return currentText().t("chat.activity.waitingForAnswer");
    if (deps.props.approval) return currentText().t("chat.activity.waitingForApproval");
    if (deps.props.browserTakeover) return currentText().t("chat.activity.waitingForBrowser");
    const hold = heldByOwnChannelWork();
    if (hold) return currentText().t("chat.activity.workingIn", { channel: hold.channelName });
    return null;
  });
  const agentActivity = createMemo<"Working" | null>(() => (activeActivityId() ? "Working" : null));
  const runningTurnRuntime = createMemo<TurnRuntime | null>(() => {
    const agent = deps.props.agent;
    if (!agent) return null;
    const key = agentConversationKey(deps.props.server?.id ?? "local", agent.id);
    const turnId = deps.props.activeTurnId;
    if (!turnId) {
      deps.turnRuntimes.delete(key);
      return null;
    }
    const known = deps.turnRuntimes.get(key);
    if (known?.turnId === turnId) return known;
    const runtime = untrack(() => ({
      turnId,
      provider: agent.provider,
      model: agent.model,
      reasoningEffort: agent.reasoningEffort,
      providerAccountId: agent.providerAccountId,
    }));
    deps.turnRuntimes.set(key, runtime);
    return runtime;
  });
  let agentActivityShowTimer: number | undefined;
  let agentActivityExitDelayTimer: number | undefined;
  let agentActivityExitTimer: number | undefined;
  const clearAgentActivityShowTimer = () => {
    if (agentActivityShowTimer === undefined) return;
    window.clearTimeout(agentActivityShowTimer);
    agentActivityShowTimer = undefined;
  };
  const clearAgentActivityExitTimer = () => {
    if (agentActivityExitTimer === undefined) return;
    window.clearTimeout(agentActivityExitTimer);
    agentActivityExitTimer = undefined;
  };
  const clearAgentActivityExitDelayTimer = () => {
    if (agentActivityExitDelayTimer === undefined) return;
    window.clearTimeout(agentActivityExitDelayTimer);
    agentActivityExitDelayTimer = undefined;
  };
  const chat = createMemo(() => agentConversationKey(deps.props.server?.id ?? "local", deps.props.agent?.id ?? ""));
  const waitsForUser = createMemo(() =>
    Boolean(deps.props.prompt || deps.props.approval || deps.props.browserTakeover),
  );
  let openChat: string | undefined;
  createEffect(
    () => ({
      activityId: activeActivityId(),
      agent: deps.props.agent,
      chat: chat(),
      waitsForUser: waitsForUser(),
    }),
    ({ activityId, agent, chat, waitsForUser }) => {
      clearAgentActivityShowTimer();
      clearAgentActivityExitDelayTimer();
      clearAgentActivityExitTimer();
      const opened = chat !== openChat;
      openChat = chat;
      if (opened) setAgentActivitySpaceReserved(Boolean(activityId));
      if (activityId) {
        const current = untrack(renderedAgentActivity);
        const nextActivity = {
          activityId,
          agent,
          detail: untrack(activeActivityDetail),
          phase: "active" as const,
        };
        if (current?.agent?.id === agent?.id || opened || waitsForUser) {
          setAgentActivitySpaceReserved(true);
          setRenderedAgentActivity(nextActivity);
          return;
        }
        const showDelay = agentActivityShowDelay();
        agentActivityShowTimer = window.setTimeout(() => {
          agentActivityShowTimer = undefined;
          if (untrack(activeActivityId) === activityId) {
            setAgentActivitySpaceReserved(true);
            setRenderedAgentActivity({ ...nextActivity, detail: untrack(activeActivityDetail) });
          }
        }, showDelay);
        return;
      }

      const current = untrack(renderedAgentActivity);
      if (!current) return;
      if (current.agent?.id !== agent?.id) {
        setRenderedAgentActivity(null);
        return;
      }

      const exitActivityId = current.activityId;
      const beginExit = () => {
        agentActivityExitDelayTimer = undefined;
        if (untrack(activeActivityId)) return;
        setRenderedAgentActivity((latest) =>
          latest?.activityId === exitActivityId ? { ...latest, phase: "exiting" } : latest,
        );
        const exitDuration = agentActivityExitDuration();
        agentActivityExitTimer = window.setTimeout(() => {
          agentActivityExitTimer = undefined;
          setRenderedAgentActivity((latest) =>
            latest?.activityId === exitActivityId && latest.phase === "exiting" ? null : latest,
          );
        }, exitDuration);
      };
      const exitDelay = agentActivityExitDelay();
      if (exitDelay === 0) beginExit();
      else agentActivityExitDelayTimer = window.setTimeout(beginExit, exitDelay);
    },
  );

  createEffect(
    () => ({ activityId: activeActivityId(), detail: activeActivityDetail() }),
    ({ activityId, detail }) => {
      if (!activityId) return;
      setRenderedAgentActivity((current) =>
        current?.activityId === activityId && current.detail !== detail ? { ...current, detail } : current,
      );
    },
  );
  const waitsForProvider = createMemo(
    () =>
      Boolean(deps.props.agent && deps.props.activeTurnId) &&
      !deps.props.prompt &&
      !deps.props.approval &&
      !deps.props.browserTakeover,
  );
  const compactionRunning = () => {
    const state = deps.props.contextState;
    const agent = deps.props.agent;
    return state?.compaction?.status === "running" && state.agentId === agent?.id && state.threadId === agent?.threadId;
  };
  const turnUpdate = () => {
    const turnId = deps.props.activeTurnId;
    if (!turnId) return null;
    const parts: unknown[] = [
      turnId,
      deps.props.activityDetail,
      deps.props.turnStepLines?.[turnId]?.lines.at(-1)?.id,
      compactionRunning(),
    ];
    for (let index = deps.props.messages.length - 1; index >= 0; index -= 1) {
      const message = deps.props.messages[index];
      if (message?.author !== "agent") continue;
      if (message.turnId !== turnId) break;
      parts.push(message.id, message.body.length, message.items?.length, message.items?.at(-1)?.length);
      if (message.plan) parts.push(JSON.stringify(message.plan));
      for (const subagent of message.subagents ?? [])
        parts.push(subagent.id, subagent.status, subagent.steps.at(-1)?.id, subagent.steps.at(-1)?.text.length);
    }
    return parts.join("\u0000");
  };
  const [lastTurnUpdateAt, setLastTurnUpdateAt] = createSignal(Date.now());
  createEffect(turnUpdate, () => {
    setLastTurnUpdateAt(Date.now());
  });
  const [clock, setClock] = createSignal(Date.now());
  createEffect(
    () => [chat(), deps.props.activeTurnId].join("\u0000"),
    () => {
      setClock(Date.now());
    },
  );
  createEffect(waitsForProvider, (waiting) => {
    if (!waiting) return;
    setLastTurnUpdateAt(Date.now());
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  });
  const [online, setOnline] = createSignal(navigator.onLine);
  const updateOnline = () => setOnline(navigator.onLine);
  window.addEventListener("online", updateOnline);
  window.addEventListener("offline", updateOnline);
  const providerSilentMinutes = createMemo(() => {
    if (!waitsForProvider() || deps.props.activityRunning || compactionRunning()) return null;
    const minutes = Math.floor((clock() - lastTurnUpdateAt()) / PROVIDER_SILENT_AFTER_MS);
    return minutes >= 1 ? minutes : null;
  });
  const providerOffline = createMemo(
    () => waitsForProvider() && !online() && clock() - lastTurnUpdateAt() >= OFFLINE_SILENT_AFTER_MS,
  );
  onCleanup(() => {
    clearAgentActivityShowTimer();
    clearAgentActivityExitDelayTimer();
    clearAgentActivityExitTimer();
    window.removeEventListener("online", updateOnline);
    window.removeEventListener("offline", updateOnline);
  });

  return {
    renderedAgentActivity,
    setRenderedAgentActivity,
    agentActivitySpaceReserved,
    setAgentActivitySpaceReserved,
    streamingAgentMessage,
    activeActivityId,
    activeActivityDetail,
    activityClock: clock,
    agentActivity,
    writingAnswer,
    runningTurnRuntime,
    providerSilentMinutes,
    providerOffline,
  };
}
