import { router } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { Typography } from "heroui-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import { SettingsContent, SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { SheetSaveAction } from "@/shared/components/sheet-save-action";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import {
  CLOUD_VOICE_KEY_PAGES,
  CLOUD_VOICE_NAMES,
  CLOUD_VOICE_PROVIDERS,
  type CloudVoiceError,
  type CloudVoiceProvider,
  testCloudKey,
} from "../model/cloud-speech";
import { removeCloudKey, saveCloudKey, saveVoiceSettings, useVoiceSettings } from "../model/voice-settings";
import { ChoiceRow } from "./voice-settings-screen";

const KEY_MAX_LENGTH = 512;

export function CloudVoiceScreen() {
  const { t } = useText();
  const settings = useVoiceSettings();
  const [selected, setSelected] = useState<CloudVoiceProvider>(settings.cloudProvider ?? "gemini");
  const [key, setKey] = useState("");
  const [state, setState] = useState<{ phase: "idle" | "saving"; error: string | null }>({
    phase: "idle",
    error: null,
  });
  const saving = state.phase === "saving";
  usePreventRemove(saving, () => undefined);
  const trimmed = key.trim();
  const hasKey = settings.cloudKeys[selected];
  const name = CLOUD_VOICE_NAMES[selected];

  const use = async (provider: CloudVoiceProvider) => {
    await saveVoiceSettings({ engine: "cloud", cloudProvider: provider });
  };

  const save = async () => {
    setState({ phase: "saving", error: null });
    try {
      await testCloudKey(selected, trimmed);
      await saveCloudKey(selected, trimmed);
      await use(selected);
      void haptics.notification("success");
      setKey("");
      setState({ phase: "idle", error: null });
      router.back();
    } catch (error) {
      void haptics.notification("error");
      const code = error instanceof Error && "code" in error ? (error as CloudVoiceError).code : null;
      setState({
        phase: "idle",
        error: t(
          code === "invalid-key"
            ? "mobile.settings.voice.cloud.keyRejected"
            : code === "network"
              ? "mobile.chat.liveVoice.networkNeeded"
              : "mobile.settings.voice.cloud.testFailed",
          { provider: name },
        ),
      });
    }
  };

  return (
    <SettingsContent>
      <SettingsSection title={t("mobile.settings.voice.cloud.title")} footer={t("mobile.settings.voice.cloud.footer")}>
        {CLOUD_VOICE_PROVIDERS.map((provider) => (
          <ChoiceRow
            key={provider}
            checked={selected === provider}
            disabled={saving}
            supportingText={
              settings.engine === "cloud" && settings.cloudProvider === provider
                ? t("mobile.settings.voice.cloud.inUse")
                : settings.cloudKeys[provider]
                  ? t("mobile.settings.voice.cloud.keySaved")
                  : t("mobile.settings.voice.cloud.needsKey")
            }
            label={CLOUD_VOICE_NAMES[provider]}
            onPress={() => {
              void haptics.selection();
              setSelected(provider);
              setKey("");
              setState({ phase: "idle", error: null });
            }}
          />
        ))}
      </SettingsSection>
      <SheetSaveAction
        dirty={Boolean(trimmed)}
        canSave={trimmed.length > 0 && trimmed.length <= KEY_MAX_LENGTH}
        pending={saving}
        label={t("mobile.settings.voice.cloud.saveKey", { provider: name })}
        pendingLabel={t("mobile.settings.voice.cloud.testing")}
        onSave={() => void save()}
      />
      <View className="gap-2">
        <SheetFormField
          label={t("mobile.settings.voice.cloud.key", { provider: name })}
          placeholder={t("mobile.settings.voice.cloud.keyPlaceholder")}
          value={key}
          editable={!saving}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          maxLength={KEY_MAX_LENGTH}
          hint={t("mobile.settings.voice.cloud.keyHint")}
          onChangeText={setKey}
          onSubmitEditing={() => {
            if (trimmed && !saving) void save();
          }}
          returnKeyType="done"
        />
        {state.error ? (
          <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="px-4 text-danger-text">
            {state.error}
          </Typography.Paragraph>
        ) : null}
      </View>
      <SettingsSection>
        {hasKey && !(settings.engine === "cloud" && settings.cloudProvider === selected) ? (
          <SettingsRow
            disclosure={false}
            onPress={() => {
              void use(selected).then(() => router.back());
            }}
          >
            <Typography.Paragraph className="text-accent">
              {t("mobile.settings.voice.cloud.use", { provider: name })}
            </Typography.Paragraph>
          </SettingsRow>
        ) : null}
        {hasKey ? (
          <SettingsRow disclosure={false} onPress={() => void removeCloudKey(selected)}>
            <Typography.Paragraph className="text-danger-text">
              {t("mobile.settings.voice.cloud.removeKey", { provider: name })}
            </Typography.Paragraph>
          </SettingsRow>
        ) : null}
        <SettingsRow onPress={() => void Linking.openURL(CLOUD_VOICE_KEY_PAGES[selected]).catch(() => undefined)}>
          <Typography.Paragraph>{t("mobile.settings.voice.cloud.getKey", { provider: name })}</Typography.Paragraph>
        </SettingsRow>
      </SettingsSection>
      <SettingsSection footer={t("mobile.settings.voice.cloud.customFooter")}>
        <SettingsRow
          supportingText={t("mobile.settings.voice.cloud.customHint")}
          onPress={() => router.push("/settings/voice-server")}
        >
          <Typography.Paragraph>{t("mobile.settings.voice.cloud.custom")}</Typography.Paragraph>
        </SettingsRow>
      </SettingsSection>
    </SettingsContent>
  );
}
