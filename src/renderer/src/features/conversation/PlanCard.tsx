import type { AgentMessage, AgentMessagePlan } from "@dani-dex/ui/data";
import { createElapsed } from "@dani-dex/ui/features/conversation/AgentActivity";
import { TaskList } from "@dani-dex/ui/features/conversation/TaskList";
import { useWorkWords } from "@dani-dex/ui/features/conversation/WorkLine";
import { useText } from "@dani-dex/ui/text";
import { createMemo, createSignal, untrack } from "solid-js";
import { planItems, planTitle, replacedPlanIds } from "../../app-message-projection";
import { useConversationViewScope } from "./conversation-scope";
import { createPlanWatch, planStepKeys, planStepMs } from "./plan-times";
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
  const { t } = useText();
  const workWords = useWorkWords();
  const turnId = untrack(() => own.message.turnId ?? "");
  const line = useTurnWork({ turnId, turnSteps: untrack(() => own.turnSteps) });
  const [sent, setSent] = createSignal(false);
  const running = () => own.message.streaming === true;
  const channelClock = createElapsed(() => (channel && running() ? 0 : undefined));
  const now = () => (channel ? channelClock() : activityClock());
  const stopped = createMemo(
    () =>
      own.plan.stopped &&
      !own.facts.replaced.has(own.message.id) &&
      props.turnStepLines?.[turnId]?.end !== "ended" &&
      own.plan.steps.some((step) => step.status !== "completed"),
  );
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
  const run = () => {
    if (running()) return line.work().state === "waiting" ? "waiting" : "running";
    return stopped() ? "stopped" : "ended";
  };
  const canSend = () => (agentReady() || agentStarting()) && !providerUpdateRequired();
  const continueFrom = (step: number) => {
    const text = own.plan.steps[step - 1]?.text;
    if (text && !sent()) setSent(sendCardMessage(t("chat.plan.continueMessage", { step, text })));
  };
  return (
    <TaskList
      items={items()}
      title={planTitle(own.plan, stopped())}
      defaultOpen={untrack(running)}
      run={run()}
      ms={channel && running() ? undefined : line.work().ms}
      onContinue={channel || props.activeTurnId ? undefined : continueFrom}
      continueDisabled={sent() || !canSend()}
    />
  );
}
