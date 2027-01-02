import { Button } from "heroui-native";
import { useState } from "react";
import { View } from "react-native";
import { SettingsSection } from "@/features/settings/components/settings-content";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import type { GlassesController } from "../model/use-glasses";

const FIELD_MAX_LENGTH = 512;

interface KeyFieldProps {
  label: string;
  saved: boolean;
  onSave: (key: string) => Promise<void>;
}

/** One secret: it can be saved or removed, and is never read back. */
function KeyField({ label, saved, onSave }: KeyFieldProps) {
  const { t } = useText();
  const [key, setKey] = useState("");
  const [failed, setFailed] = useState(false);

  const save = (next: string) => {
    void haptics.selection();
    setFailed(false);
    onSave(next).then(
      () => setKey(""),
      () => setFailed(true),
    );
  };

  return (
    <View className="gap-2">
      <SheetFormField
        label={label}
        placeholder={saved ? t("mobile.settings.glasses.gemini.keySaved") : t("mobile.settings.glasses.keys.paste")}
        value={key}
        error={failed ? t("mobile.settings.saveFailed") : undefined}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        maxLength={FIELD_MAX_LENGTH}
        onChangeText={setKey}
      />
      <View className="flex-row gap-2 px-4">
        <Button className="flex-1" isDisabled={key.trim() === ""} onPress={() => save(key.trim())}>
          <Button.Label>{t("mobile.settings.glasses.gemini.saveKey")}</Button.Label>
        </Button>
        {saved ? (
          <Button variant="secondary" onPress={() => save("")}>
            <Button.Label>{t("mobile.settings.glasses.gemini.removeKey")}</Button.Label>
          </Button>
        ) : null}
      </View>
    </View>
  );
}

/** The keys of the other voices: OpenAI, used without a Gemini key, and Fish Audio. */
export function GlassesKeysSection({ glasses }: { glasses: GlassesController }) {
  const { t } = useText();
  const { state, save } = glasses;
  return (
    <SettingsSection title={t("mobile.settings.glasses.keys.title")} footer={t("mobile.settings.glasses.keys.footer")}>
      <View className="gap-4 py-3">
        <KeyField
          label={t("mobile.settings.glasses.keys.openai")}
          saved={state?.hasOpenAiKey === true}
          onSave={(openaiKey) => save({ openaiKey })}
        />
        <KeyField
          label={t("mobile.settings.glasses.keys.fish")}
          saved={state?.hasFishKey === true}
          onSave={(fishKey) => save({ fishKey })}
        />
      </View>
    </SettingsSection>
  );
}
