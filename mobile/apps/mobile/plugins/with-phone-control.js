const fs = require("node:fs");
const path = require("node:path");
const {
  IOSConfig,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("expo/config-plugins");

// Adds control of other apps on iOS 27. `app.config.js` uses this plugin only for a build with
// DANI_IOS_PHONE_CONTROL=1, so the App Store app has none of it.
//
// - `PhoneControl.framework` (`phone-control/`) needs iOS 27 and the app supports older versions, so the
//   app does not link it. A script phase copies and signs it, and the Dash module loads it at run time.
// - The packet tunnel extension is the local route from the phone to its own developer services. Its
//   sources are in `phone-control/tunnel`. iOS asks the user before it adds the VPN.
// - Both need the Network Extensions entitlement, which EAS turns on for each bundle identifier.
//
// `phone-control/build.sh` builds the framework before this plugin runs in an EAS build.

const SOURCE_DIRECTORY = path.join(__dirname, "..", "phone-control", "tunnel");
const SOURCES = [
  "PacketTunnelProvider.swift",
  "CellUsePacketTunnelProvider.swift",
  "LocalPacketRoute.swift",
  "TunnelConfiguration.swift",
];
const NETWORK_EXTENSION = "com.apple.developer.networking.networkextension";
const TUNNEL_ENTITLEMENTS = { [NETWORK_EXTENSION]: ["packet-tunnel-provider"] };
/** `PhoneSession.swift` reads the bundle identifier of the tunnel from this key. */
const TUNNEL_KEY = "DaniDexPhoneTunnelBundleIdentifier";
const BONJOUR_SERVICES = [
  "_remotepairing-pairable-host._tcp",
  "_remotepairing._tcp",
  "_remotepairing-manual-pairing._tcp",
];
const EMBED_PHASE = "Embed PhoneControl.framework";
const FRAMEWORK = "$(SRCROOT)/../phone-control/build/PhoneControl.xcframework";

const EMBED_SCRIPT = `set -eu
case "$PLATFORM_NAME" in
  iphoneos) SLICE=ios-arm64 ;;
  iphonesimulator) SLICE=ios-arm64-simulator ;;
  *) echo "error: PhoneControl.framework has no build for $PLATFORM_NAME."; exit 1 ;;
esac
SOURCE="$SRCROOT/../phone-control/build/PhoneControl.xcframework/$SLICE/PhoneControl.framework"
TARGET="$TARGET_BUILD_DIR/$FRAMEWORKS_FOLDER_PATH/PhoneControl.framework"
if [ ! -d "$SOURCE" ]; then
  echo "error: PhoneControl.framework is missing. Run phone-control/build.sh first."
  exit 1
fi
rm -rf "$TARGET"
mkdir -p "$TARGET_BUILD_DIR/$FRAMEWORKS_FOLDER_PATH"
cp -R "$SOURCE" "$TARGET"
if [ -n "\${EXPANDED_CODE_SIGN_IDENTITY:-}" ] && [ "\${CODE_SIGNING_ALLOWED:-}" != "NO" ]; then
  /usr/bin/codesign --force --sign "$EXPANDED_CODE_SIGN_IDENTITY" --timestamp=none "$TARGET"
fi
`;

/**
 * @typedef {{ targetName: string; bundleIdentifier: string }} PhoneControlProps
 */

/** @param {string} targetName */
function infoPlist(targetName) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>${targetName}</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>XPC!</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.networkextension.packet-tunnel</string>
    <key>NSExtensionPrincipalClass</key>
    <string>$(PRODUCT_MODULE_NAME).PacketTunnelProvider</string>
  </dict>
</dict>
</plist>
`;
}

const ENTITLEMENTS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>${NETWORK_EXTENSION}</key>
  <array>
    <string>packet-tunnel-provider</string>
  </array>
</dict>
</plist>
`;

/** @type {import('expo/config-plugins').ConfigPlugin<PhoneControlProps>} */
const withTunnelFiles = (config, { targetName }) =>
  withDangerousMod(config, [
    "ios",
    (mod) => {
      const directory = path.join(mod.modRequest.platformProjectRoot, targetName);
      fs.mkdirSync(directory, { recursive: true });
      for (const file of SOURCES) fs.copyFileSync(path.join(SOURCE_DIRECTORY, file), path.join(directory, file));
      fs.writeFileSync(path.join(directory, `${targetName}-Info.plist`), infoPlist(targetName));
      fs.writeFileSync(path.join(directory, `${targetName}.entitlements`), ENTITLEMENTS);
      return mod;
    },
  ]);

/** @type {import('expo/config-plugins').ConfigPlugin<PhoneControlProps>} */
const withTunnelTarget = (config, { targetName, bundleIdentifier }) =>
  withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    // As in `with-notification-service.js`: a project read again keeps the quotes of the name.
    if (project.pbxTargetByName(targetName) || project.pbxTargetByName(`"${targetName}"`)) return mod;
    const objects = project.hash.project.objects;
    objects.PBXTargetDependency ??= {};
    objects.PBXContainerItemProxy ??= {};

    const group = project.addPbxGroup(
      [...SOURCES, `${targetName}-Info.plist`, `${targetName}.entitlements`],
      targetName,
      targetName,
    );
    for (const [key, value] of Object.entries(objects.PBXGroup)) {
      if (typeof value === "object" && value.name === undefined && value.path === undefined) {
        project.addToPbxGroup(group.uuid, key);
      }
    }

    const target = project.addTarget(targetName, "app_extension", targetName, bundleIdentifier);
    project.addBuildPhase(SOURCES, "PBXSourcesBuildPhase", "Sources", target.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);

    const configurations = project.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList];
    const sections = project.pbxXCBuildConfigurationSection();
    for (const { value } of configurations.buildConfigurations) {
      Object.assign(sections[value].buildSettings, {
        CODE_SIGN_ENTITLEMENTS: `"${targetName}/${targetName}.entitlements"`,
        CURRENT_PROJECT_VERSION: `"${config.ios?.buildNumber ?? "1"}"`,
        MARKETING_VERSION: `"${config.ios?.version ?? config.version ?? "1.0"}"`,
        // Nothing uses the tunnel before iOS 27. An older iOS installs the app and ignores the extension.
        IPHONEOS_DEPLOYMENT_TARGET: `"27.0"`,
        // The language mode of the package that the sources come from.
        SWIFT_VERSION: "6.0",
        TARGETED_DEVICE_FAMILY: `"1,2"`,
        APPLICATION_EXTENSION_API_ONLY: "YES",
        ...(config.ios?.appleTeamId ? { DEVELOPMENT_TEAM: config.ios.appleTeamId } : {}),
      });
    }
    return mod;
  });

/** @type {import('expo/config-plugins').ConfigPlugin} */
const withEmbeddedFramework = (config) =>
  withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    const [targetId, target] = IOSConfig.Target.findNativeTargetByName(project, mod.modRequest.projectName ?? "");
    if (target.buildPhases.some((/** @type {{ comment: string }} */ phase) => phase.comment === EMBED_PHASE)) {
      return mod;
    }
    project.addBuildPhase([], "PBXShellScriptBuildPhase", EMBED_PHASE, targetId, {
      shellPath: "/bin/sh",
      shellScript: EMBED_SCRIPT,
      inputPaths: [`"${FRAMEWORK}/Info.plist"`],
      outputPaths: ['"$(TARGET_BUILD_DIR)/$(FRAMEWORKS_FOLDER_PATH)/PhoneControl.framework"'],
    });
    return mod;
  });

/** @type {import('expo/config-plugins').ConfigPlugin<PhoneControlProps>} */
const withAppSettings = (config, { bundleIdentifier }) =>
  withInfoPlist(
    withEntitlementsPlist(config, (mod) => {
      const types = mod.modResults[NETWORK_EXTENSION] ?? [];
      mod.modResults[NETWORK_EXTENSION] = [...new Set([...types, ...TUNNEL_ENTITLEMENTS[NETWORK_EXTENSION]])];
      return mod;
    }),
    (mod) => {
      const info = mod.modResults;
      info[TUNNEL_KEY] = bundleIdentifier;
      info.NSBonjourServices = [...new Set([...(info.NSBonjourServices ?? []), ...BONJOUR_SERVICES])];
      info.NSLocalNetworkUsageDescription =
        "Allow Dani Dex to find and pair with this iPhone, so it can use other apps when you ask, and to connect to your desktop.";
      return mod;
    },
  );

/**
 * EAS makes the signing profile of each extension that `appExtensions` names.
 *
 * @type {import('expo/config-plugins').ConfigPlugin<PhoneControlProps>}
 */
const withTunnelSigning = (config, { targetName, bundleIdentifier }) => {
  const extensions = config.extra?.eas?.build?.experimental?.ios?.appExtensions ?? [];
  if (extensions.some((extension) => extension.targetName === targetName)) return config;
  config.extra = {
    ...config.extra,
    eas: {
      ...config.extra?.eas,
      build: {
        ...config.extra?.eas?.build,
        experimental: {
          ...config.extra?.eas?.build?.experimental,
          ios: {
            ...config.extra?.eas?.build?.experimental?.ios,
            appExtensions: [...extensions, { targetName, bundleIdentifier, entitlements: TUNNEL_ENTITLEMENTS }],
          },
        },
      },
    },
  };
  return config;
};

/** @type {import('expo/config-plugins').ConfigPlugin<PhoneControlProps>} */
module.exports = (config, props) =>
  withEmbeddedFramework(
    withTunnelTarget(withTunnelFiles(withTunnelSigning(withAppSettings(config, props), props), props), props),
  );
