import type { OpenBotDesktopApi, OperatorKeyKind, OperatorSettings } from "@openbot/contracts/ipc";
import { Button, Input, Item, ItemActions, ItemContent, ItemDescription, ItemTitle, Switch } from "@openbot/ui";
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
          {state() === "app"
            ? t("server.settings.experimentalOperatorAppKey")
            : state() === "saved"
              ? t("server.settings.experimentalOperatorSaved")
              : t("server.settings.experimentalOperatorNotSaved")}
        </ItemDescription>
      </ItemContent>
      <Show when={state() !== "app"}>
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
      </Show>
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
              <ItemTitle id="server-settings-operator-label">{t("server.settings.experimentalOperator")}</ItemTitle>
              <ItemDescription>{t("server.settings.experimentalOperatorDescription")}</ItemDescription>
              <Show when={current().enabled && (!current().hermesFound || !current().brokerFound)}>
                <ItemDescription>{t("server.settings.experimentalOperatorNotReady")}</ItemDescription>
              </Show>
            </ItemContent>
            <ItemActions>
              <Switch
                checked={current().enabled}
                disabled={props.disabled}
                onChange={(enabled) => void update(() => props.api.setEnabled(enabled))}
                aria-labelledby="server-settings-operator-label"
              />
            </ItemActions>
          </Item>
          <OperatorKeyRow
            kind="anthropic"
            settings={current()}
            disabled={props.disabled}
            save={(kind, value) => update(() => props.api.saveKey({ kind, value }))}
          />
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
