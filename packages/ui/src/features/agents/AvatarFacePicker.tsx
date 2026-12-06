import { Button } from "@openbot/ui";
import { type ComponentProps, For } from "solid-js";
import { useText } from "../../text";
import { AgentAvatar } from "./AgentAvatar";
import { OPTIONAL_CHARACTER_SEEDS } from "./character-faces";

export function AvatarFacePicker(props: {
  selectedSeed: string | null;
  hue: ComponentProps<typeof AgentAvatar>["hue"];
  color: ComponentProps<typeof AgentAvatar>["color"];
  onPick: (seed: string) => void;
}) {
  const { t } = useText();
  return (
    <>
      <div class="avatar-editor-heading">
        <span>{t("agent.setup.face")}</span>
      </div>
      <fieldset class="avatar-face-grid">
        <For each={OPTIONAL_CHARACTER_SEEDS}>
          {(seed, index) => (
            <Button
              variant="ghost"
              type="button"
              class="avatar-face-choice"
              aria-label={t("agent.setup.faceOption", { number: index() + 1 })}
              aria-pressed={props.selectedSeed === seed ? "true" : "false"}
              data-cuelume-tap="select"
              onClick={() => props.onPick(seed)}
            >
              <AgentAvatar seed={seed} hue={props.hue} color={props.color} motion="idle" />
            </Button>
          )}
        </For>
      </fieldset>
    </>
  );
}
