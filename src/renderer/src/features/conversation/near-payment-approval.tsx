import type { AgentApproval } from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import type { MediaApprovalControls } from "@dani-dex/ui/features/conversation/MediaApprovalCard";
import { NearPaymentCard } from "./conversation-cards";
import { createNearPayments } from "./near-payments";

type ApprovalAnswer = () => Promise<boolean>;

export function useNearPaymentApproval(
  local: () => boolean,
  agents: () => readonly AgentProfile[],
  media: () => MediaApprovalControls | undefined,
) {
  const { payment, wallet } = createNearPayments(local);
  const card = (approval: AgentApproval, onApprove: ApprovalAnswer, onReject: ApprovalAnswer) => {
    const pending = payment(approval);
    if (!pending) return undefined;
    return (
      <NearPaymentCard
        payment={pending}
        agent={agents().find((agent) => agent.id === approval.agentId)}
        count={media()?.approvals?.waiting(approval)}
        status={wallet.state.status}
        actions={wallet.actions}
        onApprove={onApprove}
        onReject={onReject}
      />
    );
  };
  return { payment, card, wallet };
}
