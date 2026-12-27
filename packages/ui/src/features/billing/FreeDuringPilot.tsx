import { Button, SettingsSection, Text } from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { useText } from "../../text";

export interface FreeDuringPilotProps {
  title: string;
  onClose?: (() => void) | undefined;
}

/** Dani is free during the pilot: this stands where a price, a plan or a checkout would be. */
export function FreeDuringPilot(props: FreeDuringPilotProps): JSX.Element {
  const { t } = useText();
  return (
    <section
      class="free-during-pilot"
      style={{ padding: "48px 24px", "max-width": "640px", margin: "0 auto" }}
      aria-label={props.title}
    >
      <SettingsSection title={props.title}>
        <Text tone="muted">{t("billing.free.description")}</Text>
        <Show when={props.onClose}>
          {(onClose) => (
            <Button variant="outline" onClick={() => onClose()()}>
              {t("common.close")}
            </Button>
          )}
        </Show>
      </SettingsSection>
    </section>
  );
}
