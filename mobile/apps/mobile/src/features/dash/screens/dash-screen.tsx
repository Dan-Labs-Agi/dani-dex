import { Button, Typography } from "heroui-native";
import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { SettingsContent, SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { loadDashKey, removeDashKey, saveDashKey } from "../model/dash-key";
import { dashSupported, useDashSession } from "../model/use-dash-session";

const KEYS_PAGE = "https://aistudio.google.com/apikey";

const FAILURES = {
  key: "mobile.settings.dash.failure.key",
  limit: "mobile.settings.dash.failure.limit",
  model: "mobile.settings.dash.failure.model",
  microphone: "mobile.settings.dash.failure.microphone",
  failed: "mobile.settings.dash.failure.failed",
} as const;

export function DashScreen() {
  const { t } = useText();
  const session = useDashSession();
  const [stored, setStored] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [storageFailed, setStorageFailed] = useState(false);
  const trimmed = draft.trim();
  const active = session.phase !== "idle";

  useEffect(() => {
    loadDashKey().then(setStored, () => setStorageFailed(true));
  }, []);

  const change = async (write: Promise<void>, next: string | null) => {
    try {
      await write;
      setStored(next);
      setDraft("");
      setStorageFailed(false);
      void haptics.notification("success");
    } catch {
      setStorageFailed(true);
    }
  };

  if (!dashSupported) {
    return (
      <SettingsContent>
        <Typography.Paragraph className="px-4">{t("mobile.settings.dash.unsupported")}</Typography.Paragraph>
      </SettingsContent>
    );
  }

  const failure = storageFailed ? t("mobile.settings.saveFailed") : session.failure && t(FAILURES[session.failure]);

  return (
    <SettingsContent>
      <View className="gap-3">
        <Button
          variant={active ? "secondary" : "primary"}
          isDisabled={!active && !stored}
          onPress={() => (active ? session.stop() : stored && void session.start(stored))}
        >
          <Button.Label>{t(active ? "mobile.settings.dash.stop" : "mobile.settings.dash.start")}</Button.Label>
        </Button>
        <Typography.Paragraph type="body-xs" className="px-4 text-center text-grouped-secondary">
          {t(`mobile.settings.dash.status.${session.phase}`)}
        </Typography.Paragraph>
        {failure ? (
          <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="px-4 text-danger-text">
            {failure}
          </Typography.Paragraph>
        ) : null}
      </View>
      {stored ? (
        <SettingsSection footer={t("mobile.settings.dash.privacy")}>
          <SettingsRow
            onPress={() => {
              session.stop();
              void change(removeDashKey(), null);
            }}
          >
            <Typography.Paragraph className="text-danger-text">
              {t("mobile.settings.dash.removeKey")}
            </Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : (
        <View className="gap-3">
          <SheetFormField
            label={t("mobile.settings.dash.key")}
            placeholder={t("mobile.settings.dash.key")}
            value={draft}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            maxLength={512}
            hint={t("mobile.settings.dash.privacy")}
            onChangeText={setDraft}
          />
          <Button isDisabled={!trimmed} onPress={() => void change(saveDashKey(trimmed), trimmed)}>
            <Button.Label>{t("mobile.settings.dash.saveKey")}</Button.Label>
          </Button>
          <Button variant="ghost" onPress={() => void Linking.openURL(KEYS_PAGE).catch(() => undefined)}>
            <Button.Label>{t("mobile.settings.dash.getKey")}</Button.Label>
          </Button>
        </View>
      )}
    </SettingsContent>
  );
}
