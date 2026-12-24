import { useText } from "@dani-dex/ui/text";

export function TasksEmptyPitch() {
  const { t } = useText();
  return (
    <div class="tasks-page-empty-pitch">
      <h3 class="tasks-page-empty-title">
        <span class="tasks-page-empty-lead">{t("conversation.tasks.empty.lead")}</span>
        <span>{t("conversation.tasks.empty.title")}</span>
      </h3>
      <p class="tasks-page-empty-lines">
        <span>{t("conversation.tasks.empty.together")}</span>
        <span>{t("conversation.tasks.empty.waits")}</span>
      </p>
    </div>
  );
}
