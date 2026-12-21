import type { OpenBotDesktopApi, OperatorKeyKind, OperatorSettings } from "@openbot/contracts/ipc";
import { Button, Input, Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { createSignal, onSettled, Show } from "solid-js";

export type OperatorSettingsPort = OpenBotDesktopApi["operator"];

function OperatorKeyRow(props: {
  kind: OperatorKeyKind;
  settings: OperatorSettings;
  disabled: boolean;
  save: (kind: OperatorKeyKind, value: string) => Promise<boolean>;
}) {
  const { t } = useText();
  const [draft, setDraft] = createSignal("");
  const label = () =>
    props.kind === "anthropic"
      ? t("server.settings.experimentalOperatorAnthropic")
      : t("server.settings.experimentalOperatorComposio");
  const state = () => (props.kind === "anthropic" ? props.settings.anthropicKey : props.settings.composioKey);
  const save = async () => {
    const value = draft().trim();
    if (value && (await props.save(props.kind, value))) setDraft("");
  };
  return (
    <Item class="settings-modal-row">
      <ItemContent>
        <ItemTitle>{label()}</ItemTitle>
        <ItemDescription>
          {state() === "saved"
            ? t("server.settings.experimentalOperatorSaved")
            : t("server.settings.experimentalOperatorNotSaved")}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Show when={draft().trim()}>
          <Button variant="outline" size="sm" type="button" disabled={props.disabled} onClick={() => void save()}>
            {t("common.save")}
          </Button>
        </Show>
        <Input
          type="password"
          size="sm"
          autocomplete="off"
          spellcheck={false}
          aria-label={label()}
          value={draft()}
          disabled={props.disabled}
          onValueChange={setDraft}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
          }}
        />
      </ItemActions>
    </Item>
  );
}

export function ServerOperatorSetting(props: {
  api: OperatorSettingsPort;
  disabled: boolean;
  run: (key: string, action: () => Promise<void>) => Promise<boolean>;
}) {
  const { t } = useText();
  const [settings, setSettings] = createSignal<OperatorSettings | undefined>(undefined);
  onSettled(() => {
    void props.api.status().then(setSettings, () => undefined);
  });
  const update = (action: () => Promise<OperatorSettings>) =>
    props.run("operator", async () => {
      setSettings(await action());
    });
  return (
    <Show when={settings()}>
      {(current) => (
        <>
          <Item>
            <ItemContent>
              <ItemTitle>{t("server.settings.experimentalOperator")}</ItemTitle>
              <ItemDescription>{t("server.settings.experimentalOperatorDescription")}</ItemDescription>
              <Show when={!current().hermesFound || !current().brokerFound}>
                <ItemDescription>{t("server.settings.experimentalOperatorNotReady")}</ItemDescription>
              </Show>
              <Show when={current().chatStateLost}>
                <ItemDescription>{t("server.settings.experimentalOperatorStateLost")}</ItemDescription>
              </Show>
            </ItemContent>
          </Item>
          <Show when={current().anthropicKey !== "app"}>
            <OperatorKeyRow
              kind="anthropic"
              settings={current()}
              disabled={props.disabled}
              save={(kind, value) => update(() => props.api.saveKey({ kind, value }))}
            />
          </Show>
          <OperatorKeyRow
            kind="composio"
            settings={current()}
            disabled={props.disabled}
            save={(kind, value) => update(() => props.api.saveKey({ kind, value }))}
          />
        </>
      )}
    </Show>
  );
}
