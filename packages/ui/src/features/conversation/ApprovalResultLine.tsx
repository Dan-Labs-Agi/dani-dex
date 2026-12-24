import { classifyFailure } from "@dani-dex/telemetry";
import { Button, Check, CheckCheck, toast, X } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createSignal, Match, Show, Switch, untrack } from "solid-js";
import type { ApprovalResult } from "./approval-results";

const FRESH_MS = 1_000;

const WORDS = {
  allowed: { outcome: "prompt.approval.result.allowed", note: "prompt.approval.result.once" },
  always: { outcome: "prompt.approval.result.always", note: "prompt.approval.result.fullAccess" },
  "asks-again": { outcome: "prompt.approval.result.allowed", note: "prompt.approval.result.asksAgain" },
  denied: { outcome: "prompt.approval.result.denied", note: "prompt.approval.result.goesOn" },
} as const;

export function ApprovalResultLine(props: { result: ApprovalResult }) {
  const { t, errorMessage } = useText();
  const [undoing, setUndoing] = createSignal(false);
  const fresh = untrack(() => Date.now() - props.result.at < FRESH_MS);
  const words = () => WORDS[props.result.outcome];
  const undo = async (action: () => Promise<void>) => {
    if (undoing()) return;
    setUndoing(true);
    try {
      await action();
    } catch (error) {
      toast.error(errorMessage(error, t("prompt.approval.result.undoFailed")), {
        report: { operation: "turn", source: "action", cause_code: classifyFailure(error) },
      });
    } finally {
      setUndoing(false);
    }
  };
  return (
    <div class="approval-result" data-outcome={props.result.outcome} data-enters={fresh ? "" : undefined}>
      <Switch fallback={<Check class="approval-result-icon" aria-hidden="true" />}>
        <Match when={props.result.outcome === "always"}>
          <CheckCheck class="approval-result-icon" aria-hidden="true" />
        </Match>
        <Match when={props.result.outcome === "denied"}>
          <X class="approval-result-icon" aria-hidden="true" />
        </Match>
      </Switch>
      <p role="status">
        <strong>{t(words().outcome)}</strong> {t(words().note, { name: props.result.agentName })}
      </p>
      <Show when={props.result.undo}>
        {(action) => (
          <Button type="button" variant="ghost" size="xs" disabled={undoing()} onClick={() => void undo(action())}>
            {t("menu.undo")}
          </Button>
        )}
      </Show>
    </div>
  );
}
