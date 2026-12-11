import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Показать на этом компьютере",
  "teachDesktop.namePlaceholder": "Назовите рабочий процесс",
  "teachDesktop.start": "Начать запись",
  "teachDesktop.stop": "Остановить и сохранить",
  "teachDesktop.cancel": "Отмена",
  "teachDesktop.tryAgain": "Повторить",
  "teachDesktop.recording": "Идёт запись. Шагов: {count}",
  "teachDesktop.saved": "Сохранено шагов: {count}. Запрос уже в поле ввода сообщения.",
  "teachDesktop.tooShort": "Сохранять нечего. Сначала выполните задачу в своих приложениях.",
  "teachDesktop.secretNote": "Вводимый текст не сохраняется. Поля паролей скрываются.",
  "teachDesktop.denied":
    "Разрешите Dani доступ в разделе «Системные настройки» > «Конфиденциальность и безопасность» > «Универсальный доступ», затем попробуйте ещё раз.",
  "teachDesktop.unsupported": "Запись щелчков и ввода доступна только в приложении для Mac.",
  "teachDesktop.error": "Не удалось выполнить запись. Попробуйте ещё раз.",
  "teachDesktop.request":
    "Создайте навык «{name}» из рабочего процесса, показанного только что. Используйте list_taught_workflows, а затем draft_workflow_skill с идентификатором процесса. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
