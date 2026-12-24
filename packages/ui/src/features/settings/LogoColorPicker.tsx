import { APP_LOGO_COLOR_HEX, APP_LOGO_COLORS, type AppLogoColor } from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import { Button } from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { useText } from "../../text";

export const LOGO_COLOR_LABEL = {
  lavender: "settings.logoColor.lavender",
  green: "settings.logoColor.green",
  gold: "settings.logoColor.gold",
  terracotta: "settings.logoColor.terracotta",
  blue: "settings.logoColor.blue",
  rose: "settings.logoColor.rose",
  pink: "settings.logoColor.pink",
  beige: "settings.logoColor.beige",
  gray: "settings.logoColor.gray",
  white: "settings.logoColor.white",
} as const satisfies Record<AppLogoColor, AppTextKey>;

export interface LogoColorPickerProps {
  value: AppLogoColor;
  onChange: (value: AppLogoColor) => void;
}

export function LogoColorPicker(props: LogoColorPickerProps): JSX.Element {
  const { t } = useText();
  return (
    <fieldset class="logo-color-grid" aria-label={t("settings.logoColor.title")}>
      <For each={APP_LOGO_COLORS}>
        {(color) => (
          <Button
            variant="ghost"
            type="button"
            class={["logo-color-choice", { "logo-color-choice-selected": props.value === color }]}
            aria-label={t(LOGO_COLOR_LABEL[color])}
            aria-pressed={props.value === color ? "true" : "false"}
            data-cuelume-tap="select"
            onClick={() => props.onChange(color)}
          >
            <span class="logo-color-swatch" style={{ background: APP_LOGO_COLOR_HEX[color] }} />
          </Button>
        )}
      </For>
    </fieldset>
  );
}
