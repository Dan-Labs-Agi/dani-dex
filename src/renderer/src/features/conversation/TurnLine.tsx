import type { AgentStepsTrace } from "@dani-dex/ui/features/conversation/AgentSteps";
import { ApprovalResultLine } from "@dani-dex/ui/features/conversation/ApprovalResultLine";
import { WorkLine } from "@dani-dex/ui/features/conversation/WorkLine";
import { useText } from "@dani-dex/ui/text";
import { createMemo, Show } from "solid-js";
import { useShowAgentSteps } from "../../agent-steps-preference";
import { useConversationViewScope } from "./conversation-scope";
import type { createTurnSteps } from "./turn-steps";

export function TurnLine(own: {
  turnId: string;
  turnSteps: ReturnType<typeof createTurnSteps>;
  trace: AgentStepsTrace;
}) {
  const {
    activeActivityDetail,
    activityClock,
    agentProviderName,
    props,
    providerOffline,
    providerSilentMinutes,
    writingAnswer,
  } = useConversationViewScope();
  const { sourceText } = useText();
  const showAgentSteps = useShowAgentSteps();
  const active = createMemo(() => props.activeTurnId === own.turnId);
  const work = createMemo(() =>
    own.turnSteps.work(
      own.turnId,
      active()
        ? {
            waiting: Boolean(props.prompt || props.approval || props.browserTakeover),
            writing: writingAnswer(),
            now: activityClock(),
          }
        : undefined,
    ),
  );
  const notice = () => {
    const text = work().notice;
    return text === undefined ? undefined : sourceText(text);
  };
  const waitingText = () => (active() ? activeActivityDetail() : undefined);
  const waitingFor = () =>
    active() && (providerSilentMinutes() !== null || providerOffline()) ? agentProviderName() : undefined;
  const trace = () => (active() ? undefined : own.trace);
  const approvalResult = createMemo(() =>
    props.agent
      ? props.mediaApproval?.approvals?.results(props.agent.id).find((result) => result.turnId === own.turnId)
      : undefined,
  );
  return (
    <>
      <WorkLine
        agentName={props.agent?.name}
        work={work()}
        detail={notice()}
        waitingText={waitingText()}
        waitingFor={waitingFor()}
        kinds={own.turnSteps.workKinds(own.turnId, !active())}
        steps={own.turnSteps.stepsOfTurn(own.turnId)}
        stepsOpenByDefault={showAgentSteps()}
        trace={trace()}
      />
      <Show when={approvalResult()}>{(result) => <ApprovalResultLine result={result()} />}</Show>
    </>
  );
}
