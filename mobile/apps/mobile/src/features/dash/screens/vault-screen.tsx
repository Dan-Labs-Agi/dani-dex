import { Button, Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import { Check } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { checkDeviceUnlock } from "@/features/app-lock/model/app-lock";
import { SettingsContent, SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { SheetSaveAction } from "@/shared/components/sheet-save-action";
import { haptics } from "@/shared/lib/haptics";
import { currentText, useText } from "@/shared/lib/text";
import { placeholderOf } from "../agent/placeholders";
import { native } from "../model/native-module";
import {
  bannedWord,
  deleteSecret,
  saveSecret,
  VAULT_KINDS,
  VaultError,
  type VaultKind,
  vaultEntries,
} from "../model/vault";

const KINDS = {
  LOGIN: "mobile.settings.dash.secrets.kind.LOGIN",
  WIFI: "mobile.settings.dash.secrets.kind.WIFI",
  NOTE: "mobile.settings.dash.secrets.kind.NOTE",
} as const;

/** What to tell the owner when a secret was not saved. */
function problemText(error: unknown): string {
  const { t } = currentText();
  const problem = error instanceof VaultError ? error.problem : "unavailable";
  if (problem === "payment") return t("mobile.settings.dash.secrets.payment", { word: (error as VaultError).word });
  if (problem === "empty") return t("mobile.settings.dash.secrets.noValue");
  if (problem === "apps") return t("mobile.settings.dash.secrets.noApps");
  if (problem === "characters") return t("mobile.settings.dash.secrets.characters");
  if (problem === "locked") return t("mobile.settings.dash.secrets.locked");
  // Most often: no secure screen lock, which the Keystore key requires.
  return t("mobile.settings.dash.secrets.needsLock");
}

/**
 * Adds and removes vault entries. Typed only, never voice, and kept out of screenshots, including
 * the ones Dash itself takes.
 */
export function VaultScreen() {
  const { t } = useText();
  const [accent] = useThemeColor(["accent"]);
  const [entries, setEntries] = useState(vaultEntries);
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<VaultKind>("LOGIN");
  const [secret, setSecret] = useState("");
  const [apps, setApps] = useState("");
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<{ text: string; failed: boolean } | null>(null);

  useEffect(() => {
    void native?.setScreenSecure(true);
    return () => void native?.setScreenSecure(false);
  }, []);

  const save = async () => {
    setPending(true);
    setNote(null);
    try {
      // A refused name needs no unlock prompt.
      if (bannedWord(label) === null && !native?.vaultUnlocked()) {
        const reason = t("mobile.settings.dash.secrets.unlock");
        const unlocked = native?.ios
          ? await native.ios.vaultUnlock(reason)
          : (await checkDeviceUnlock(reason, t("common.cancel"))) === "success";
        if (!unlocked) throw new VaultError("locked");
      }
      saveSecret(
        label,
        kind,
        apps
          .split(/[, ]/)
          .map((name) => name.trim())
          .filter(Boolean),
        secret,
      );
      setLabel("");
      setSecret("");
      setApps("");
      setEntries(vaultEntries());
      setNote({ text: t("mobile.settings.dash.secrets.saved"), failed: false });
      void haptics.notification("success");
    } catch (error) {
      setNote({ text: problemText(error), failed: true });
      void haptics.notification("error");
    } finally {
      setPending(false);
    }
  };

  const remove = (id: string, name: string) =>
    Alert.alert(t("mobile.settings.dash.secrets.deleteConfirm", { name }), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("mobile.settings.dash.secrets.delete"),
        style: "destructive",
        onPress: () => void deleteSecret(id).then(() => setEntries(vaultEntries())),
      },
    ]);

  return (
    <SettingsContent>
      <SheetSaveAction
        dirty={Boolean(label || secret || apps)}
        canSave={!pending}
        pending={pending}
        label={t("mobile.settings.dash.secrets.save")}
        onSave={() => void save()}
      />
      <Typography.Paragraph type="body-xs" className="px-4 text-grouped-secondary">
        {t(native?.ios ? "mobile.settings.dash.ios.secretsExplain" : "mobile.settings.dash.secrets.explain")}
      </Typography.Paragraph>
      <View className="gap-3">
        <SheetFormField
          label={t("mobile.settings.dash.secrets.name")}
          placeholder={t("mobile.settings.dash.secrets.nameExample")}
          value={label}
          onChangeText={setLabel}
        />
        <SettingsSection>
          {VAULT_KINDS.map((candidate) => (
            <SettingsRow
              key={candidate}
              disclosure={false}
              checked={candidate === kind}
              trailing={candidate === kind ? <Check size={18} color={accent} /> : null}
              onPress={() => setKind(candidate)}
            >
              <Typography.Paragraph>{t(KINDS[candidate])}</Typography.Paragraph>
            </SettingsRow>
          ))}
        </SettingsSection>
        <SheetFormField
          label={t("mobile.settings.dash.secrets.value")}
          placeholder={t("mobile.settings.dash.secrets.value")}
          value={secret}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          importantForAutofill="no"
          secureTextEntry
          onChangeText={setSecret}
        />
        <SheetFormField
          label={t("mobile.settings.dash.secrets.apps")}
          placeholder={t(
            native?.ios ? "mobile.settings.dash.ios.secretsApps" : "mobile.settings.dash.secrets.appsExample",
          )}
          value={apps}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setApps}
        />
        {note ? (
          <Typography.Paragraph
            accessibilityRole="alert"
            type="body-xs"
            className={note.failed ? "px-4 text-danger-text" : "px-4 text-grouped-secondary"}
          >
            {note.text}
          </Typography.Paragraph>
        ) : null}
      </View>
      <SettingsSection title={t("mobile.settings.dash.secrets.list")}>
        {entries.length ? (
          entries.map((entry) => (
            <SettingsRow
              key={entry.id}
              disclosure={false}
              supportingText={`${placeholderOf(entry.id)} → ${entry.apps.join(", ")}`}
              trailing={
                <Button size="sm" variant="ghost" onPress={() => remove(entry.id, entry.label)}>
                  <Button.Label className="text-danger-text">{t("mobile.settings.dash.secrets.delete")}</Button.Label>
                </Button>
              }
            >
              <Typography.Paragraph>{`${entry.label} · ${t(KINDS[entry.kind])}`}</Typography.Paragraph>
            </SettingsRow>
          ))
        ) : (
          <SettingsRow>
            <Typography.Paragraph>{t("mobile.settings.dash.secrets.empty")}</Typography.Paragraph>
          </SettingsRow>
        )}
      </SettingsSection>
    </SettingsContent>
  );
}
