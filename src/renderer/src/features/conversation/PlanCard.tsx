import type { AgentMessage, AgentMessagePlan } from "@dani-dex/ui/data";
import { createElapsed } from "@dani-dex/ui/features/conversation/AgentActivity";
import { TaskList } from "@dani-dex/ui/features/conversation/TaskList";
import { useWorkWords } from "@dani-dex/ui/features/conversation/WorkLine";
import { createMemo, createSignal, untrack } from "solid-js";
import { planContinueMessage, planItems, planTitle, replacedPlanIds } from "../../app-message-projection";
import { useConversationViewScope } from "./conversation-scope";
import { createPlanWatch, planContinue, planRun, planStepKeys, planStepMs } from "./plan-times";
import { useTurnWork } from "./TurnLine";
import type { createTurnSteps } from "./turn-steps";

export function createPlanFacts() {
  const { props, timelineMessages } = useConversationViewScope();
  const watch = createPlanWatch();
  const times = createMemo(() => watch(props.messages, Date.now()));
  const replaced = createMemo(() => replacedPlanIds(timelineMessages()));
  return () => ({ times: times(), replaced: replaced() });
}

export function PlanCard(own: {
  plan: AgentMessagePlan;
  message: AgentMessage;
  facts: ReturnType<ReturnType<typeof createPlanFacts>>;
  turnSteps: ReturnType<typeof createTurnSteps>;
}) {
  const { activityClock, agentReady, agentStarting, channel, props, providerUpdateRequired, sendCardMessage } =
    useConversationViewScope();
  const workWords = useWorkWords();
  const turnId = untrack(() => own.message.turnId ?? "");
  const line = useTurnWork({ turnId, turnSteps: untrack(() => own.turnSteps) });
  const [sent, setSent] = createSignal(false);
  const running = () => own.message.streaming === true;
  const channelClock = createElapsed(() => (channel && running() ? 0 : undefined));
  const now = () => (channel ? channelClock() : activityClock());
  const run = createMemo(() =>
    planRun(own.plan, {
      streaming: running(),
      waiting: line.work().state === "waiting",
      replaced: own.facts.replaced.has(own.message.id),
      end: props.turnStepLines?.[turnId]?.end,
    }),
  );
  const stopped = () => run() === "stopped";
  const words = () => workWords({ work: line.work(), detail: line.notice(), waitingFor: line.waitingFor() });
  const items = createMemo(() => {
    const times = own.facts.times.get(own.message.id);
    const keys = planStepKeys(own.plan.steps);
    return planItems(own.plan, running(), stopped()).map((item, index) => {
      const active = item.state === "active";
      return {
        ...item,
        detail: active && line.active() && !channel ? words() : undefined,
        ms: active || item.state === "done" ? planStepMs(times?.get(keys[index] ?? ""), now()) : undefined,
      };
    });
  });
  const offer = () =>
    planContinue({
      channel: Boolean(channel),
      turnRuns: Boolean(props.activeTurnId),
      canSend: (agentReady() || agentStarting()) && !providerUpdateRequired(),
      sent: sent(),
    });
  const continueFrom = (step: number) => {
    const message = planContinueMessage(own.plan, step);
    if (message && !sent()) setSent(sendCardMessage(message));
  };
  return (
    <TaskList
      items={items()}
      title={planTitle(own.plan, stopped())}
      defaultOpen={untrack(running)}
      run={run()}
      ms={channel && running() ? undefined : line.work().ms}
      onContinue={offer() === "hidden" ? undefined : continueFrom}
      continueDisabled={offer() === "off"}
    />
  );
}
