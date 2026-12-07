import { useText } from "@openbot/ui/text";
import { createSignal, Show } from "solid-js";
import { ContextImportPanel } from "../conversation/ContextImportPanel";
import { addPendingContext, pendingContextCount } from "./pending-context-import";

const HELD_ROOM = 40;

/** First-run step: bring context from another assistant. It is held until the first agent exists. */
export function FirstRunContextStep() {
  const { t } = useText();
  const [held, setHeld] = createSignal(pendingContextCount());
  return (
    <section class="onboarding-panel onboarding-panel-context" aria-labelledby="onboarding-title">
      <h1 id="onboarding-title">{t("onboarding.context.title")}</h1>
      <p>{t("onboarding.context.subtitle")}</p>
      <ContextImportPanel
        startOpen
        room={HELD_ROOM}
        limit={HELD_ROOM}
        onSave={async (texts) => {
          addPendingContext(texts);
          setHeld(pendingContextCount());
          return [];
        }}
      />
      <Show when={held() > 0}>
        <p role="status">{t("onboarding.context.held", { count: held() })}</p>
      </Show>
    </section>
  );
}
