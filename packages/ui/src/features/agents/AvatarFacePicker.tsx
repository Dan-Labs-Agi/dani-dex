import { type AvatarColor, type AvatarHue, isChiefOnlyAvatarHue } from "@dani-dex/contracts/ipc";
import { Button } from "@dani-dex/ui";
import { AVATAR_COLOR_CHOICES, type AvatarColorChoice } from "@dani-dex/ui/bloub-avatar";
import { For } from "solid-js";
import { useText } from "../../text";
import { AgentAvatar } from "./AgentAvatar";
import { avatarColorChoiceLabel } from "./avatar-hue-label";
import { OPTIONAL_CHARACTER_SEEDS } from "./character-faces";

export function AvatarFacePicker(props: {
  selectedSeed: string | null;
  hue: AvatarHue | null;
  color: AvatarColor | null | undefined;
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

// Purple (Indigo and Violet) is Chief of Staff's colour, so agents are not offered it.
const AGENT_COLOR_CHOICES = AVATAR_COLOR_CHOICES.filter((choice) => !isChiefOnlyAvatarHue(choice.hue));

export function AvatarColorGrid(props: {
  automaticSelected: boolean;
  isSelected: (option: AvatarColorChoice) => boolean;
  onAutomatic: () => void;
  onChoose: (option: AvatarColorChoice) => void;
}) {
  const { t } = useText();
  return (
    <>
      <div class="avatar-editor-heading">
        <span>{t("agentSettings.avatar.color")}</span>
      </div>
      <fieldset class="avatar-color-grid" aria-label={t("agentSettings.avatar.colorLabel")}>
        <Button
          variant="ghost"
          type="button"
          class={["avatar-color-choice", { "avatar-choice-selected": props.automaticSelected }]}
          aria-label={t("agentSettings.avatar.autoColor")}
          aria-pressed={props.automaticSelected ? "true" : "false"}
          data-cuelume-tap="select"
          onClick={() => props.onAutomatic()}
        >
          <span class="avatar-color-swatch avatar-color-swatch-auto">{t("agentSettings.avatar.autoInitial")}</span>
        </Button>
        <For each={AGENT_COLOR_CHOICES}>
          {(option) => (
            <Button
              variant="ghost"
              type="button"
              class={["avatar-color-choice", { "avatar-choice-selected": props.isSelected(option) }]}
              aria-label={t("agentSettings.avatar.hueColor", { hue: t(avatarColorChoiceLabel(option)) })}
              aria-pressed={props.isSelected(option) ? "true" : "false"}
              data-cuelume-tap="select"
              onClick={() => props.onChoose(option)}
            >
              <span class="avatar-color-swatch" style={{ background: option.swatch }} />
            </Button>
          )}
        </For>
      </fieldset>
    </>
  );
}
