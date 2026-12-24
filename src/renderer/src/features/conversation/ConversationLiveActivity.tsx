import { ChannelActivityIndicator, type ChannelWorker } from "@dani-dex/ui/features/channels/ChannelActivityIndicator";
import { createElapsed } from "@dani-dex/ui/features/conversation/AgentActivity";
import type { AgentStep } from "@dani-dex/ui/features/conversation/AgentSteps";
import { agentActivityExitDelay, agentActivityExitDuration } from "@dani-dex/ui/features/conversation/activity-timing";
import { WorkLine } from "@dani-dex/ui/features/conversation/WorkLine";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createSignal, Show, untrack } from "solid-js";
import { useShowAgentSteps } from "../../agent-steps-preference";
import { useConversationViewScope } from "./conversation-scope";
import type { createTurnSteps } from "./turn-steps";

export function ConversationLiveActivity(own: { turnSteps: ReturnType<typeof createTurnSteps> }) {
  const { channel } = useConversationViewScope();
  return (
    <Show when={channel} fallback={<WorkWithoutTurn />}>
      <ChannelLiveActivity turnSteps={own.turnSteps} />
    </Show>
  );
}

function WorkWithoutTurn() {
  const { activeDeliveries, agentActivity, props, renderedAgentActivity } = useConversationViewScope();
  const { t } = useText();
  const starting = () => {
    if (props.activeTurnId || !agentActivity() || activeDeliveries().some((delivery) => delivery.turnId)) return null;
    return renderedAgentActivity();
  };
  const backgroundWorkSince = () =>
    props.activeTurnId || agentActivity() ? undefined : props.backgroundWorkSince?.(null);
  const elapsed = createElapsed(backgroundWorkSince);
  const detail = () => (backgroundWorkSince() === undefined ? starting()?.detail : t("chat.activity.backgroundWork"));
  return (
    <Show when={starting() || backgroundWorkSince() !== undefined}>
      <div class="work-line-alone">
        <WorkLine
          agentName={props.agent?.name}
          work={{ state: "working", kind: "think", steps: 0, ms: elapsed() }}
          detail={detail()}
        />
      </div>
    </Show>
  );
}

function ChannelLiveActivity(own: { turnSteps: ReturnType<typeof createTurnSteps> }) {
  const { channel } = useConversationViewScope();
  const showAgentSteps = useShowAgentSteps();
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
  return (
    <div class="agent-activity-slot">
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
    </div>
  );
}
