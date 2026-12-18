import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/app";

export const messages = {
  "error.app.externalLinkProtocol": "Solo se pueden abrir enlaces HTTP(S) en el navegador externo.",
  "error.app.notificationsUnsupported": "Este sistema no admite notificaciones de escritorio.",
  "error.app.notificationSettingsMissing": "Este sistema no tiene una página de ajustes de notificaciones.",
  "error.app.notReady": "Dani Dex no está listo.",
  "error.app.macSecureStorageUnavailable": "El almacenamiento seguro de macOS no está disponible.",
  "error.app.secretStorageUnavailable": "El almacenamiento de secretos del sistema no está disponible.",
  "error.app.sessionStorageLocked":
    "Dani Dex no puede guardar tu sesión porque el almacenamiento seguro de este Mac está bloqueado. Inicia sesión en este Mac y vuelve a intentarlo.",
  "error.app.remoteIdentityUnavailable": "La identidad del host remoto no está disponible.",
  "error.app.iceServersMissing": "Remote Signal aún no ha proporcionado servidores ICE.",
  "error.app.finishLocalTest": "Termina la prueba local antes de cambiar de pantalla.",
  "error.app.windowBlockedBySecuritySoftware":
    "Es probable que el software de seguridad de este ordenador haya detenido la ventana de dani-dex. En tu software de seguridad, por ejemplo Kaspersky, añade dani-dex.exe como aplicación de confianza. Después, vuelve a iniciar dani-dex.",
} as const satisfies PartialTranslation<typeof source>;
