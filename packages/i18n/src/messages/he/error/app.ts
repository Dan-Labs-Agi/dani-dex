import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/app";

export const messages = {
  "error.app.externalLinkProtocol": "אפשר לפתוח בדפדפן החיצוני רק קישורי HTTP(S).",
  "error.app.notificationsUnsupported": "המערכת הזו אינה תומכת בהתראות שולחן עבודה.",
  "error.app.notificationSettingsMissing": "במערכת הזו אין דף הגדרות התראות.",
  "error.app.notReady": "Dani Dex אינו מוכן.",
  "error.app.macSecureStorageUnavailable": "האחסון המאובטח של macOS אינו זמין.",
  "error.app.secretStorageUnavailable": "אחסון הסודות של המערכת אינו זמין.",
  "error.app.sessionStorageLocked":
    "Dani Dex לא יכול לשמור את הכניסה שלך כי האחסון המאובטח ב-Mac הזה נעול. היכנס ל-Mac הזה ונסה שוב.",
  "error.app.remoteIdentityUnavailable": "זהות המארח המרוחק אינה זמינה.",
  "error.app.iceServersMissing": "Remote Signal עדיין לא סיפק שרתי ICE.",
  "error.app.finishLocalTest": "יש לסיים את הבדיקה המקומית לפני החלפת תצוגות.",
  "error.app.windowBlockedBySecuritySoftware":
    "כנראה שתוכנת אבטחה במחשב הזה עצרה את החלון של Dani Dex. בתוכנת האבטחה, למשל Kaspersky, יש להוסיף את dani-dex.exe כאפליקציה מהימנה. לאחר מכן יש להפעיל את Dani Dex שוב.",
} as const satisfies PartialTranslation<typeof source>;
