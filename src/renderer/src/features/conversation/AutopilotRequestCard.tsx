import { autopilotRequestReply } from "@dani-dex/contracts/agent-autopilot-command";
import type { ConversationUiBlock, UiBlockResponse, UiBlockState, UiConfirmBlock } from "@dani-dex/contracts/ui-blocks";
import { UiConfirmBlock as ConfirmCard } from "@dani-dex/ui/features/conversation/ui-blocks/UiConfirmBlock";
import { useText } from "@dani-dex/ui/text";
import { createSignal } from "solid-js";
import type { SendMessageResult } from "./conversation-types";

export interface AutopilotRequest {
  block: ConversationUiBlock;
  spec: UiConfirmBlock;
}

export function autopilotRequestOf(message: { uiBlock?: ConversationUiBlock | undefined; questionPrompt?: unknown }) {
  const block = message.uiBlock;
  if (!block || message.questionPrompt || block.spec.type !== "confirm") return undefined;
  return block.blockId.startsWith("autopilot:") ? { block, spec: block.spec } : undefined;
}

export function AutopilotRequestCard(props: {
  request: AutopilotRequest;
  onReply: (text: string) => Promise<SendMessageResult>;
}) {
  const { t, sourceText } = useText();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string>();
  const spec = (): UiConfirmBlock => ({
    ...props.request.spec,
    title: sourceText(props.request.spec.title),
    actions: props.request.spec.actions.map((action) => ({ ...action, label: sourceText(action.label) })),
  });
  const state = (): UiBlockState => {
    const current = props.request.block.state;
    return current.outcome ? { ...current, outcome: sourceText(current.outcome) } : current;
  };

  async function respond(response: UiBlockResponse): Promise<void> {
    const reply = autopilotRequestReply(props.request.block.blockId, response.actionId);
    if (!reply || busy()) return;
    setBusy(true);
    setError(undefined);
    const failure = await props.onReply(reply).then(
      (result) => ("error" in result ? result.error : undefined),
      () => t("uiBlock.error.answerFailed"),
    );
    setBusy(false);
    setError(failure);
  }

  return (
    <ConfirmCard
      spec={spec()}
      state={state()}
      busy={busy()}
      error={error()}
      onRespond={(response) => void respond(response)}
    />
  );
}
