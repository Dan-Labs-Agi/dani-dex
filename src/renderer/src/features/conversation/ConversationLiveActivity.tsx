import { ChannelActivityIndicator, type ChannelWorker } from "@dani-dex/ui/features/channels/ChannelActivityIndicator";
import { AgentActivityIndicator, type AgentWork } from "@dani-dex/ui/features/conversation/AgentActivity";
import type { AgentStep } from "@dani-dex/ui/features/conversation/AgentSteps";
import { agentActivityExitDelay, agentActivityExitDuration } from "@dani-dex/ui/features/conversation/activity-timing";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createSignal, Show, untrack } from "solid-js";
import { useShowAgentSteps } from "../../agent-steps-preference";
import { useConversationViewScope } from "./conversation-scope";
import type { createTurnSteps } from "./turn-steps";

export function ConversationLiveActivity(own: { turnSteps: ReturnType<typeof createTurnSteps> }) {
  const {
    activityClock,
    agentActivity,
    agentActivitySpaceReserved,
    agentProviderName,
    channel,
    props,
    providerOffline,
    providerSilentMinutes,
    renderedAgentActivity,
    setAgentActivitySlotElement,
    writingAnswer,
  } = useConversationViewScope();
  const { t, sourceText } = useText();
  const showAgentSteps = useShowAgentSteps();
  const work = createMemo<AgentWork>((previous) => {
    if (previous && !agentActivity()) return previous;
    return own.turnSteps.work(props.activeTurnId, {
      waiting: Boolean(props.prompt || props.approval || props.browserTakeover),
      writing: writingAnswer(),
      now: activityClock(),
    });
  });
  const notice = () => {
    const text = work().notice;
    return text === undefined ? null : sourceText(text);
  };
  const waitingFor = () => (providerSilentMinutes() !== null || providerOffline() ? agentProviderName() : undefined);
  const channelSteps = createMemo(() => (channel ? own.turnSteps.workingSteps(channel.workingTurns()) : []));
  const [channelActivity, setChannelActivity] = createSignal<{
    workers: ChannelWorker[];
    steps: readonly AgentStep[];
    phase: "active" | "exiting";
  } | null>(null);
  createEffect(
    (): ChannelWorker[] => channel?.workers() ?? [],
    (workers) => {
      if (workers.length > 0) {
        setChannelActivity({ workers, steps: untrack(channelSteps), phase: "active" });
        return;
      }
      if (!untrack(channelActivity)) return;
      let exitTimer: number | undefined;
      const delayTimer = window.setTimeout(() => {
        setChannelActivity((latest) => latest && { ...latest, phase: "exiting" });
        exitTimer = window.setTimeout(() => setChannelActivity(null), agentActivityExitDuration());
      }, agentActivityExitDelay());
      return () => {
        window.clearTimeout(delayTimer);
        window.clearTimeout(exitTimer);
      };
    },
  );
  createEffect(channelSteps, (steps) => {
    if (untrack(channelActivity)?.phase === "active" && untrack(() => channel?.workers().length))
      setChannelActivity((latest) => latest && { ...latest, steps });
  });
  const backgroundWorkSince = () => (props.activeTurnId ? undefined : props.backgroundWorkSince?.(null));
  return (
    <div
      class="agent-activity-slot"
      data-reserved={agentActivitySpaceReserved() ? "true" : "false"}
      ref={setAgentActivitySlotElement}
    >
      <Show
        when={!channel}
        fallback={
          <Show when={channelActivity()}>
            {(activity) => (
              <ChannelActivityIndicator
                workers={activity().workers}
                steps={activity().steps}
                phase={activity().phase}
                stepsOpenByDefault={showAgentSteps()}
              />
            )}
          </Show>
        }
      >
        <Show
          when={renderedAgentActivity()}
          fallback={
            <Show when={backgroundWorkSince()}>
              {(since) => (
                <AgentActivityIndicator
                  agent={props.agent}
                  detail={t("chat.activity.backgroundWork")}
                  since={since()}
                />
              )}
            </Show>
          }
        >
          {(activity) => (
            <AgentActivityIndicator
              agent={activity().agent}
              work={work()}
              detail={activity().detail ?? notice()}
              phase={activity().phase}
              steps={own.turnSteps.activeSteps()}
              stepsOpenByDefault={showAgentSteps()}
              waitingFor={waitingFor()}
              plain={props.responseStyle === "natural"}
            />
          )}
        </Show>
      </Show>
    </div>
  );
}
