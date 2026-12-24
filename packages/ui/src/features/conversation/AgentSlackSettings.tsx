import type { AgentSlackIdentity } from "@dani-dex/contracts/agent-slack-identity";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { Button } from "../../button";
import { useText } from "../../text";

const SLACK_STATE_LABEL = {
  off: "agentSettings.slack.state.off",
  pending: "agentSettings.slack.state.pending",
  connected: "agentSettings.slack.state.connected",
} as const;

export interface AgentSlackSettingsProps {
  identity: AgentSlackIdentity;
  busy?: boolean;
  /** Starts the Slack install for this agent's own bot. The host runs it. */
  onAdd: () => void;
  onRemove: () => void;
}

/**
 * The "Add to Slack" section of one agent's settings. The Slack bot always carries the agent's own name,
 * so the name is shown, not edited.
 */
export function AgentSlackSettings(props: AgentSlackSettingsProps): JSX.Element {
  const { t } = useText();
  const state = () => props.identity.state;
  return (
    <section class="agent-slack-settings" aria-label={t("agentSettings.slack.title")}>
      <h3 class="settings-link-section-title">{t("agentSettings.slack.title")}</h3>
      <p class="agent-slack-name">{t("agentSettings.slack.name", { name: props.identity.name })}</p>
      <p class="agent-slack-hint">{t("agentSettings.slack.sameName")}</p>
      <p class="agent-slack-status" role="status">
        {t(SLACK_STATE_LABEL[state()])}
      </p>
      <Show
        when={state() === "connected"}
        fallback={
          <Button type="button" size="sm" disabled={props.busy || state() === "pending"} onClick={() => props.onAdd()}>
            {t("agentSettings.slack.add")}
          </Button>
        }
      >
        <Button type="button" size="sm" variant="outline" disabled={props.busy} onClick={() => props.onRemove()}>
          {t("agentSettings.slack.remove")}
        </Button>
      </Show>
    </section>
  );
}
