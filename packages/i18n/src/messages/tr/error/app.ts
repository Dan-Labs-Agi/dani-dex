import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/app";

export const messages = {
  "error.app.externalLinkProtocol": "Harici tarayıcıda yalnızca HTTP(S) bağlantıları açılabilir.",
  "error.app.notificationsUnsupported": "Bu sistem masaüstü bildirimlerini desteklemiyor.",
  "error.app.notificationSettingsMissing": "Bu sistemin bildirim ayarları sayfası yok.",
  "error.app.notReady": "Dani Dex hazır değil.",
  "error.app.macSecureStorageUnavailable": "macOS güvenli depolaması kullanılamıyor.",
  "error.app.secretStorageUnavailable": "Sistem gizli anahtar depolaması kullanılamıyor.",
  "error.app.sessionStorageLocked":
    "Bu Mac'teki güvenli depolama kilitli olduğu için Dani Dex oturum açmayı kaydedemiyor. Bu Mac'te oturum açın ve yeniden deneyin.",
  "error.app.remoteIdentityUnavailable": "Uzak ana makine kimliği kullanılamıyor.",
  "error.app.iceServersMissing": "Remote Signal henüz ICE sunucularını sağlamadı.",
  "error.app.finishLocalTest": "Ekranları değiştirmeden önce yerel testi bitirin.",
  "error.app.windowBlockedBySecuritySoftware":
    "Bu bilgisayardaki güvenlik yazılımı muhtemelen dani-dex penceresini durdurdu. Güvenlik yazılımınızda, örneğin Kaspersky'de, dani-dex.exe dosyasını güvenilir uygulama olarak ekleyin. Ardından dani-dex'u yeniden başlatın.",
} as const satisfies PartialTranslation<typeof source>;
