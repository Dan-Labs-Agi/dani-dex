import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { compileModsAsync } = require("expo/config-plugins");
const plist = require("@expo/plist").default;
const xcode = require("xcode");
const appRoot = join(__dirname, "..");
const appConfig = JSON.parse(readFileSync(join(appRoot, "app.json"), "utf8")).expo;
const resolveConfig = require("../app.config.js");
const VARIABLE = "DANI_IOS_PHONE_CONTROL";
const PLUGIN = "./plugins/with-phone-control";
const NETWORK_EXTENSION = "com.apple.developer.networking.networkextension";

type PluginEntry = string | [string, Record<string, string>];
const pluginName = (entry: PluginEntry) => (typeof entry === "string" ? entry : entry[0]);

function configWith(value: string | undefined) {
  const before = process.env[VARIABLE];
  if (value === undefined) delete process.env[VARIABLE];
  else process.env[VARIABLE] = value;
  try {
    return resolveConfig({ config: structuredClone(appConfig) });
  } finally {
    if (before === undefined) delete process.env[VARIABLE];
    else process.env[VARIABLE] = before;
  }
}

describe("app.config.js", () => {
  it.each([undefined, "", "0"])("has no phone control when the variable is %s", (value) => {
    const config = configWith(value);
    expect(config.plugins).toEqual(appConfig.plugins);
    expect(JSON.stringify(config)).not.toMatch(/phone-?control|PhoneTunnel/iu);
  });

  it("only adds the plugin when the variable is 1", () => {
    const { plugins, ...rest } = configWith("1");
    const { plugins: _plugins, ...restWithout } = configWith(undefined);
    expect(rest).toEqual(restWithout);
    expect(plugins.slice(0, -1)).toEqual(appConfig.plugins);
    expect(pluginName(plugins.at(-1))).toBe(PLUGIN);
  });
});

describe("with-phone-control", () => {
  const temporary = mkdtempSync(join(tmpdir(), "phone-control-"));
  const clean = join(temporary, "clean");
  const controlled = join(temporary, "controlled");

  const props = Object.fromEntries(
    configWith("1")
      .plugins.filter((entry: PluginEntry) => typeof entry !== "string")
      .map((entry: [string, Record<string, string>]) => entry),
  );

  /** The iOS project of the Expo template that the installed `expo` has, as `prebuild` makes it. */
  function template(directory: string) {
    mkdirSync(directory);
    const archive = join(require.resolve("expo/package.json"), "..", "template.tgz");
    writeFileSync(join(directory, "template.tgz"), readFileSync(archive));
    execFileSync("tar", ["-xzf", "template.tgz"], { cwd: directory });
    renameSync(join(directory, "package", "ios"), join(directory, "ios"));
    writeFileSync(join(directory, "package.json"), "{}");
  }

  async function generate(directory: string, withControl: boolean) {
    let config: Record<string, unknown> = {
      name: "HelloWorld",
      slug: "app",
      version: "1.2.3",
      ios: { bundleIdentifier: "run.openbot.mobile", infoPlist: {} },
    };
    const service = "./plugins/with-notification-service";
    config = require("./with-notification-service")(config, props[service]);
    if (withControl) config = require("./with-phone-control")(config, props[PLUGIN]);
    return compileModsAsync(config, { projectRoot: directory, platforms: ["ios"] });
  }

  function project(directory: string) {
    const file = join(directory, "ios", "HelloWorld.xcodeproj", "project.pbxproj");
    return { text: readFileSync(file, "utf8"), parsed: xcode.project(file).parseSync() };
  }
  const readPlist = (...file: string[]) => plist.parse(readFileSync(join(controlled, "ios", ...file), "utf8"));

  let config: Record<string, unknown>;
  beforeAll(async () => {
    template(clean);
    template(controlled);
    await generate(clean, false);
    config = await generate(controlled, true);
  }, 60_000);
  afterAll(() => rmSync(temporary, { recursive: true, force: true }));

  it("puts nothing in a project that does not use it", () => {
    expect(project(clean).text).not.toMatch(/PhoneControl|PhoneTunnel/u);
    expect(existsSync(join(clean, "ios", "DaniDexPhoneTunnel"))).toBe(false);
  });

  it("adds the packet tunnel target with its sources and entitlement", () => {
    const { parsed } = project(controlled);
    const objects = parsed.hash.project.objects;
    const target = parsed.pbxTargetByName('"DaniDexPhoneTunnel"');
    expect(target.productType).toBe('"com.apple.product-type.app-extension"');

    const phase = target.buildPhases.find((entry: { comment: string }) => entry.comment === "Sources");
    const compiled = objects.PBXSourcesBuildPhase[phase.value].files.map((file: { comment: string }) =>
      file.comment.replace(" in Sources", "").replaceAll('"', ""),
    );
    const swift = readdirSync(join(controlled, "ios", "DaniDexPhoneTunnel")).filter((file) => file.endsWith(".swift"));
    expect(compiled.sort()).toEqual(swift.sort());
    expect(swift).toEqual(readdirSync(join(appRoot, "phone-control", "tunnel")).sort());

    const embedded = Object.values<{ files?: { comment: string }[] }>(objects.PBXCopyFilesBuildPhase);
    const copies = embedded.flatMap((copy) => copy.files ?? []).filter((file) => /PhoneTunnel/u.test(file.comment));
    expect(copies).toHaveLength(1);

    const list = parsed.pbxXCConfigurationList()[target.buildConfigurationList];
    for (const { value } of list.buildConfigurations) {
      expect(parsed.pbxXCBuildConfigurationSection()[value].buildSettings).toMatchObject({
        PRODUCT_BUNDLE_IDENTIFIER: '"run.openbot.mobile.PhoneTunnel"',
        CODE_SIGN_ENTITLEMENTS: '"DaniDexPhoneTunnel/DaniDexPhoneTunnel.entitlements"',
        IPHONEOS_DEPLOYMENT_TARGET: '"27.0"',
        MARKETING_VERSION: '"1.2.3"',
      });
    }
    expect(readPlist("DaniDexPhoneTunnel", "DaniDexPhoneTunnel.entitlements")).toEqual({
      [NETWORK_EXTENSION]: ["packet-tunnel-provider"],
    });
    expect(readPlist("DaniDexPhoneTunnel", "DaniDexPhoneTunnel-Info.plist").NSExtension).toEqual({
      NSExtensionPointIdentifier: "com.apple.networkextension.packet-tunnel",
      NSExtensionPrincipalClass: "$(PRODUCT_MODULE_NAME).PacketTunnelProvider",
    });
  });

  it("embeds the framework in the app and does not link it", () => {
    const { parsed, text } = project(controlled);
    const app = parsed.pbxTargetByName("HelloWorld");
    const phases = app.buildPhases.filter((entry: { comment: string }) => /PhoneControl/u.test(entry.comment));
    expect(phases).toHaveLength(1);
    const phase = parsed.hash.project.objects.PBXShellScriptBuildPhase[phases[0].value];
    const script: string = JSON.parse(phase.shellScript.replaceAll("\n", "\\n"));
    expect(script).toContain("/usr/bin/codesign --force --sign");
    execFileSync("bash", ["-n"], { input: script });
    // Xcode links only what a build file names.
    expect(text).not.toMatch(/PhoneControl\.(xc)?framework in /u);
  });

  it("gives the app the tunnel identifier, the entitlement and the local network keys", () => {
    const info = readPlist("HelloWorld", "Info.plist");
    expect(info.DaniDexPhoneTunnelBundleIdentifier).toBe("run.openbot.mobile.PhoneTunnel");
    expect(info.NSBonjourServices).toEqual(
      expect.arrayContaining([
        "_remotepairing-pairable-host._tcp",
        "_remotepairing._tcp",
        "_remotepairing-manual-pairing._tcp",
      ]),
    );
    expect(info.NSLocalNetworkUsageDescription).toContain("this iPhone");
    const entitlements = readPlist("HelloWorld", "HelloWorld.entitlements");
    expect(entitlements[NETWORK_EXTENSION]).toEqual(["packet-tunnel-provider"]);
  });

  it("names the extension for EAS signing, next to the other extensions", () => {
    expect(config).toHaveProperty("extra.eas.build.experimental.ios.appExtensions", [
      expect.objectContaining({ targetName: "DaniDexNotificationService" }),
      {
        targetName: "DaniDexPhoneTunnel",
        bundleIdentifier: "run.openbot.mobile.PhoneTunnel",
        entitlements: { [NETWORK_EXTENSION]: ["packet-tunnel-provider"] },
      },
    ]);
  });

  it("adds nothing twice to a project that has it", async () => {
    const before = project(controlled).text;
    await generate(controlled, true);
    expect(project(controlled).text).toBe(before);
  });
});
