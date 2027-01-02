const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

// Adds the Dash button to the Home Screen widgets and, from iOS 18, to Control Center. They live in the
// widget extension that `expo-widgets` already makes, so they need no target or signing of their own.
// `expo-widgets` writes the whole extension again at each prebuild, as one `index.swift`, so the Swift
// of the button goes into that file.
//
// Put this plugin before `expo-widgets` in `app.json`: Expo runs the file changes of plugins from the
// last one to the first, and this one needs the file that `expo-widgets` writes.

const SOURCES = [
  path.join(__dirname, "shortcuts", "StartDash.swift"),
  path.join(__dirname, "dash-widget", "DashWidget.swift"),
];
const LAST_WIDGET = "WidgetLiveActivity()";

/** @param {string} bundle */
function addDashWidget(bundle) {
  const parts = bundle.split(LAST_WIDGET);
  if (parts.length !== 2) throw new Error("expo-widgets writes its widget bundle in another way: update this plugin.");
  const list = `DashStartWidget()
    if #available(iOS 18.0, *) {
      DashStartControl()
    }
    ${LAST_WIDGET}`;
  return [parts.join(list), ...SOURCES.map((file) => fs.readFileSync(file, "utf8"))].join("\n");
}

/** @type {import('expo/config-plugins').ConfigPlugin<{ targetName: string }>} */
module.exports = (config, { targetName }) =>
  withDangerousMod(config, [
    "ios",
    (mod) => {
      const file = path.join(mod.modRequest.platformProjectRoot, targetName, "index.swift");
      fs.writeFileSync(file, addDashWidget(fs.readFileSync(file, "utf8")));
      return mod;
    },
  ]);
