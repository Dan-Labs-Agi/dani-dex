import type { AgentMode } from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import { Check, ChevronDown, ConfirmDialog, DropdownMenu, toast } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createSignal, For, Show } from "solid-js";

export interface ComposerModeMenuProps {
  mode: AgentMode;
  modes: readonly AgentMode[];
  asksWhenTold: boolean;
  onChange: (mode: AgentMode) => Promise<void>;
}

const MODE_ORDER = ["ask", "auto", "plan", "bypass"] as const satisfies readonly AgentMode[];

const MODE_TEXT = {
  plan: { label: "composer.mode.plan", detail: "composer.mode.planDetail" },
  ask: { label: "composer.mode.ask", detail: "composer.mode.askDetail" },
  auto: { label: "composer.mode.auto", detail: "composer.mode.autoDetail" },
  yolo: { label: "composer.mode.auto", detail: "composer.mode.autoDetail" },
  bypass: { label: "composer.mode.bypass", detail: "composer.mode.bypassDetail" },
} as const satisfies Record<AgentMode, { label: AppTextKey; detail: AppTextKey }>;

export function ComposerModeMenu(props: ComposerModeMenuProps) {
  const { t } = useText();
  const [confirming, setConfirming] = createSignal(false);
  const save = (mode: AgentMode) => {
    void props.onChange(mode).catch(() => toast.error(t("composer.mode.failed")));
  };
  const choose = (mode: AgentMode) => {
    if (mode === props.mode) return;
    if (mode === "bypass") setConfirming(true);
    else save(mode);
  };
  return (
    <>
      <DropdownMenu.Root placement="top-start" gutter={8} modal={false}>
        <DropdownMenu.Trigger
          class="composer-mode"
          data-mode={props.mode}
          aria-label={t("composer.mode.label", { mode: t(MODE_TEXT[props.mode].label) })}
        >
          <span>{t(MODE_TEXT[props.mode].label)}</span>
          <ChevronDown aria-hidden="true" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content class="composer-mode-menu" aria-label={t("composer.mode.title")}>
            <For each={MODE_ORDER.filter((mode) => props.modes.includes(mode))}>
              {(mode) => (
                <DropdownMenu.Item
                  role="menuitemradio"
                  aria-checked={mode === props.mode ? "true" : "false"}
                  class={{ "ui-action-menu-danger": mode === "bypass" }}
                  onSelectAfterClose={() => choose(mode)}
                >
                  <span class="composer-mode-option">
                    <strong>{t(MODE_TEXT[mode].label)}</strong>
                    <span>{t(MODE_TEXT[mode].detail)}</span>
                  </span>
                  <Show when={mode === props.mode}>
                    <Check aria-hidden="true" />
                  </Show>
                </DropdownMenu.Item>
              )}
            </For>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <ConfirmDialog
        open={confirming()}
        tone="default"
        initialFocus="cancel"
        title={t("composer.mode.bypassTitle")}
        description={t(
          props.asksWhenTold ? "composer.mode.bypassDescriptionAskFirst" : "composer.mode.bypassDescription",
        )}
        cancelLabel={t("common.cancel")}
        confirmLabel={t("composer.mode.bypassConfirm")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          save("bypass");
        }}
      />
    </>
  );
}
