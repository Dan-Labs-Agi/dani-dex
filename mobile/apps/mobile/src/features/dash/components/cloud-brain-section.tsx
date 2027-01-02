import { Button, Typography } from "heroui-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { useText } from "@/shared/lib/text";
import type { CloudBrain } from "../agent/cloud-executor";
import { loadCloudBrain, removeCloudBrain, saveCloudBrain } from "../model/cloud-brain";
import { startCloudTask, stopDash, useDashSession } from "../model/dash-session";

const EMPTY: CloudBrain = { baseUrl: "", model: "", apiKey: "" };

/** A typed task run by the owner's own OpenAI-compatible server. */
export function CloudBrainSection({ control }: { control: boolean }) {
  const { t } = useText();
  const session = useDashSession();
  const [saved, setSaved] = useState<CloudBrain | null>(null);
  const [draft, setDraft] = useState(EMPTY);
  const [task, setTask] = useState("");
  const [failed, setFailed] = useState(false);
  const active = session.phase !== "idle";

  useEffect(() => {
    loadCloudBrain().then(setSaved, () => setFailed(true));
  }, []);

  const field = (key: keyof CloudBrain, label: string, secret = false) => (
    <SheetFormField
      label={label}
      placeholder={label}
      value={draft[key]}
      autoCapitalize="none"
      autoCorrect={false}
      secureTextEntry={secret}
      maxLength={512}
      onChangeText={(value) => setDraft((current) => ({ ...current, [key]: value }))}
    />
  );

  const save = () => {
    const next = { baseUrl: draft.baseUrl.trim(), model: draft.model.trim(), apiKey: draft.apiKey.trim() };
    saveCloudBrain(next).then(
      () => {
        setSaved(next);
        setDraft(EMPTY);
      },
      () => setFailed(true),
    );
  };

  return (
    <View className="gap-3">
      <Typography.Paragraph className="px-4">{t("mobile.settings.dash.brain")}</Typography.Paragraph>
      {failed ? (
        <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="px-4 text-danger-text">
          {t("mobile.settings.saveFailed")}
        </Typography.Paragraph>
      ) : null}
      {saved ? (
        <>
          <SheetFormField
            label={t("mobile.settings.dash.task")}
            placeholder={t("mobile.settings.dash.task")}
            value={task}
            maxLength={2000}
            hint={saved.baseUrl}
            onChangeText={setTask}
          />
          <Button
            isDisabled={!active && (!control || !task.trim())}
            onPress={() => (active ? stopDash() : void startCloudTask(saved, task.trim()))}
          >
            <Button.Label>{t(active ? "mobile.settings.dash.stop" : "mobile.settings.dash.start")}</Button.Label>
          </Button>
          {session.note ? (
            <Typography.Paragraph type="body-xs" className="px-4 text-center text-grouped-secondary">
              {session.note}
            </Typography.Paragraph>
          ) : null}
          <Button
            variant="ghost"
            onPress={() => {
              removeCloudBrain().then(
                () => setSaved(null),
                () => setFailed(true),
              );
            }}
          >
            <Button.Label>{t("mobile.settings.dash.brainRemove")}</Button.Label>
          </Button>
        </>
      ) : (
        <>
          {field("baseUrl", t("mobile.settings.dash.brainUrl"))}
          {field("model", t("mobile.settings.dash.brainModel"))}
          {field("apiKey", t("mobile.settings.dash.key"), true)}
          <Button isDisabled={!draft.baseUrl.trim()} onPress={save}>
            <Button.Label>{t("mobile.settings.dash.brainSave")}</Button.Label>
          </Button>
        </>
      )}
      <Typography.Paragraph type="body-xs" className="px-4 text-grouped-secondary">
        {t("mobile.settings.dash.brainHint")}
      </Typography.Paragraph>
    </View>
  );
}
