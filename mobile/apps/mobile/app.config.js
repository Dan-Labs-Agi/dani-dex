const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

// Android notifications come through Firebase Cloud Messaging, which needs the Firebase file of the
// app. The file is optional, so the app builds before the Firebase project exists, and such a build
// gets no notifications on Android. The file has public identifiers only; the account service has the
// key that sends.
const GOOGLE_SERVICES_FILE = "./google-services.json";

// The Android build fails when the file lists no app with the configured package id, so it is
// attached only when it has a matching client.
const hasClientForPackage = (file, packageName) => {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return (data.client ?? []).some(
      (client) => client.client_info?.android_client_info?.package_name === packageName,
    );
  } catch {
    return false;
  }
};

// Control of other apps on iOS 27, for builds that go directly to a phone (`ios-control` in
// eas.json). Without the variable, the config has no trace of it.
const PHONE_CONTROL_PLUGIN = [
  "./plugins/with-phone-control",
  { targetName: "DaniDexPhoneTunnel", bundleIdentifier: "run.openbot.mobile.PhoneTunnel" },
];

/** @param {{ config: import('expo/config').ExpoConfig }} context */
module.exports = ({ config }) => {
  // Personal builds (scripts/build-android-apk.ps1): drop the owner and project id that app.json
  // pins to someone else's Expo account, so the build runs under whoever is logged in to EAS.
  // The project id comes from the gitignored .eas-project-id file, written by that script.
  if (process.env.EXPO_PERSONAL_BUILD) {
    const { owner: _owner, ...withoutOwner } = config;
    const { projectId: _projectId, ...eas } = config.extra?.eas ?? {};
    const idFile = join(__dirname, ".eas-project-id");
    const projectId = process.env.EXPO_EAS_PROJECT_ID ||
      (existsSync(idFile) ? readFileSync(idFile, "utf8").trim() : undefined);
    config = {
      ...withoutOwner,
      extra: { ...config.extra, eas: projectId ? { ...eas, projectId } : eas },
    };
  }
  if (process.env.DANI_IOS_PHONE_CONTROL === "1") {
    config = { ...config, plugins: [...(config.plugins ?? []), PHONE_CONTROL_PLUGIN] };
  }
  const path = join(__dirname, GOOGLE_SERVICES_FILE);
  if (existsSync(path) && hasClientForPackage(path, config.android?.package)) {
    return { ...config, android: { ...config.android, googleServicesFile: GOOGLE_SERVICES_FILE } };
  }
  return config;
};
