import { defineMessages } from "../../../message";

export const messages = defineMessages("error.app", {
  "error.app.externalLinkProtocol": "Only HTTP(S) links can open in the external browser.",
  "error.app.notificationsUnsupported": "This system does not support desktop notifications.",
  "error.app.notificationSettingsMissing": "This system has no notification settings page.",
  "error.app.notReady": "Dani Dex is not ready.",
  "error.app.macSecureStorageUnavailable": "macOS secure storage is unavailable.",
  "error.app.secretStorageUnavailable": "System secret storage is unavailable.",
  "error.app.sessionStorageLocked":
    "dani-dex cannot save your sign-in because secure storage on this Mac is locked. Sign in to this Mac, then try again.",
  "error.app.remoteIdentityUnavailable": "The remote host identity is unavailable.",
  "error.app.iceServersMissing": "Remote Signal has not supplied ICE servers yet.",
  "error.app.finishLocalTest": "Finish the local test before switching displays.",
  "error.app.windowBlockedBySecuritySoftware":
    "Security software on this computer probably stopped the dani-dex window. In your security software, for example Kaspersky, add dani-dex.exe as a trusted application. Then start dani-dex again.",
  "error.app.operatorKeyInvalid": "This key is not in the expected format.",
  "error.app.operatorKeySaveFailed": "The key could not be saved.",
});
