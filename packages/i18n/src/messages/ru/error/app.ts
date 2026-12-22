import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/app";

export const messages = {
  "error.app.externalLinkProtocol": "Во внешнем браузере можно открывать только ссылки HTTP(S).",
  "error.app.notificationsUnsupported": "Эта система не поддерживает уведомления на рабочем столе.",
  "error.app.notificationSettingsMissing": "В этой системе нет страницы настроек уведомлений.",
  "error.app.notReady": "Dani Dex не готов.",
  "error.app.macSecureStorageUnavailable": "Защищённое хранилище macOS недоступно.",
  "error.app.secretStorageUnavailable": "Системное хранилище секретов недоступно.",
  "error.app.sessionStorageLocked":
    "Dani Dex не может сохранить вход: защищённое хранилище на этом Mac заблокировано. Войдите в этот Mac и повторите попытку.",
  "error.app.remoteIdentityUnavailable": "Идентификатор удалённого хоста недоступен.",
  "error.app.iceServersMissing": "Remote Signal ещё не передал ICE-серверы.",
  "error.app.finishLocalTest": "Завершите локальную проверку, прежде чем переключать экраны.",
  "error.app.windowBlockedBySecuritySoftware":
    "Вероятно, защитная программа на этом компьютере остановила окно Dani Dex. Добавьте dani-dex.exe в доверенные программы в защитной программе, например в Kaspersky. Затем снова запустите Dani Dex.",
} as const satisfies PartialTranslation<typeof source>;
