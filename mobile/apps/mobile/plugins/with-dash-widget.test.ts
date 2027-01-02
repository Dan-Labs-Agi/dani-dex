import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { compileModsAsync } = require("expo/config-plugins");
const appConfig = JSON.parse(readFileSync(join(__dirname, "..", "app.json"), "utf8")).expo;

type PluginEntry = string | [string, unknown];
const nameOf = (entry: PluginEntry) => (typeof entry === "string" ? entry : entry[0]);
const PLUGINS: Record<string, (config: object, props: unknown) => object> = {
  "./plugins/with-dash-widget": require("./with-dash-widget"),
  "expo-widgets": (config, props) => {
    const plugin = require("expo-widgets/app.plugin.js");
    return (plugin.default ?? plugin)(config, props);
  },
};

const project = mkdtempSync(join(tmpdir(), "dash-widget-"));
beforeAll(async () => {
  const archive = join(require.resolve("expo/package.json"), "..", "template.tgz");
  writeFileSync(join(project, "template.tgz"), readFileSync(archive));
  execFileSync("tar", ["-xzf", "template.tgz"], { cwd: project });
  renameSync(join(project, "package", "ios"), join(project, "ios"));
  writeFileSync(join(project, "package.json"), "{}");
  let config: object = {
    name: "HelloWorld",
    slug: "app",
    version: "1.2.3",
    ios: { bundleIdentifier: "run.openbot.mobile", infoPlist: {} },
    _internal: { projectRoot: project },
  };
  // In the order of `app.json`, which decides which plugin writes its files first.
  for (const entry of appConfig.plugins as PluginEntry[]) {
    const plugin = PLUGINS[nameOf(entry)];
    if (plugin) config = plugin(config, typeof entry === "string" ? undefined : entry[1]);
  }
  await compileModsAsync(config, { projectRoot: project, platforms: ["ios"] });
}, 60_000);
afterAll(() => rmSync(project, { recursive: true, force: true }));

it("adds the Dash button to the widget bundle that expo-widgets wrote", () => {
  const bundle = readFileSync(join(project, "ios", "ExpoWidgetsTarget", "index.swift"), "utf8");
  const body = bundle.slice(bundle.indexOf("WidgetBundle"), bundle.indexOf("WidgetLiveActivity()"));
  expect(body).toContain("DashStartWidget()");
  expect(body).toContain("DashStartControl()");
  for (const type of ["StartDashIntent: AppIntent", "DashStartWidget: Widget", "DashStartControl: ControlWidget"])
    expect(bundle.split(`struct ${type}`)).toHaveLength(2);
  expect(bundle).toContain("import WidgetKit");
});

it("lets iOS run the task that keeps a session going", () => {
  expect(appConfig.ios.infoPlist.BGTaskSchedulerPermittedIdentifiers).toContain("run.openbot.mobile.dash.*");
});
