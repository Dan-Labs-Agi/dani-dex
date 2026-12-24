import type { AgentProfile } from "@dani-dex/ui/data";
import { AgentAvatar } from "@dani-dex/ui/features/agents/AgentAvatar";
import { useText } from "@dani-dex/ui/text";
import { Show } from "solid-js";

export type ApprovalAgent = Pick<AgentProfile, "name" | "avatarSeed" | "avatarHue" | "avatarColor" | "avatarUrl">;

export function ApprovalAgentRow(props: { agent: ApprovalAgent | undefined; count?: number | undefined }) {
  const { t, format } = useText();
  return (
    <>
      <Show when={props.agent}>
        {(agent) => (
          <span class="approval-agent">
            <AgentAvatar agent={agent()} mood="waiting" class="approval-agent-avatar" />
            <strong>{agent().name}</strong>
          </span>
        )}
      </Show>
      <Show when={(props.count ?? 0) > 1}>
        <span class="approval-position">
          {t("prompt.approval.position", { position: format.number(1), count: format.number(props.count ?? 0) })}
        </span>
      </Show>
    </>
  );
}
