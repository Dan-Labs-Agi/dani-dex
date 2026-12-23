import { join, resolve } from "node:path";
import { CHROME_EXTENSION_URL } from "@dani-dex/contracts/browser-extension";
import { bugReportFormUrl } from "@dani-dex/contracts/feedback";
import { HOSTED_SERVER_CONTACT_URL } from "@dani-dex/contracts/hosted-servers";
import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import {
  type AnalyticsPreference,
  type AppInfo,
  type AppSetupState,
  type AppVariant,
  type ChatWindowTarget,
  type ExternalDestination,
  type ExternalLinkBrowser,
  externalLinkAppName,
  GROK_BOT_EXPORT_URL,
} from "@dani-dex/contracts/ipc";
import type { AppTranslate } from "@dani-dex/i18n";
import { analyticsOnByDefault } from "@dani-dex/telemetry";
import { Effect } from "effect";
import { app, type BrowserWindow, dialog, type OpenDialogOptions, type WebContents } from "electron";
import { version as developmentVersion } from "../../../package.json";
import type { AgentService } from "../../backend/agent/agent-service";
import type { BrowserHost } from "../../backend/browser/browser-host";
import type { MailboxStore } from "../../backend/stores/mailbox-store";
import type { AgentDefaultsPreferenceStore } from "../agent-defaults-preference-store";
import type { AgentMemoryLimitSetting } from "../agent-memory-limit-preference-store";
import type { AnalyticsPreferenceService } from "../analytics-preference-service";
import type { AppBehaviorService } from "../app-behavior-service";
import type { AppearanceService } from "../appearance/appearance-service";
import type { ApprovalAutomation } from "../approval-automation-store";
import type { BusyMessageModePreferenceStore } from "../busy-message-mode-preference-store";
import type { ExternalLinkOpener, ExternalLinkPreferenceStore } from "../external-link-opener";
import { feedbackFacts } from "../feedback";
import { listInstalledFonts } from "../installed-fonts";
import type { InterfaceSizeService } from "../interface-size-service";
import type { LanguageService } from "../language-service";
import { aboveAppsScreenSupport } from "../linux-wayland-output";
import type { LogoColorService } from "../logo-color-service";
import { MAC_PERMISSION_URLS } from "../mac-permission-urls";
import { exportDaniDexData, exportDiagnostics } from "../maintenance-service";
import { operatorInstalled } from "../operator-service";
import { isTailscaleConnected } from "../private-network-detection";
import type { RemoteNetworkRoutePreferenceStore } from "../remote-network-route-preference-store";
import type { RemoteSessionCache } from "../remote-session-cache";
import type { RemoteSessionReusePreferenceStore } from "../remote-session-reuse-preference-store";
import { readSetupState, writeSetupState } from "../setup-store";
import { systemHourCycle } from "../system-hour-cycle";
import type { UpdateService } from "../updates/update-service";
import {
  parseAnalyticsPreference,
  parseAppAppearancePreference,
  parseAppBehaviorPreferenceChange,
  parseAppInterfaceSizePreference,
  parseAppLanguagePreference,
  parseAppLogoColorPreference,
  parseChatWindowTarget,
  parseExternalDestination,
  parseExternalLinkPreference,
  parsePreviewSkillRoute,
  parseRemoteNetworkRoutePreference,
  parseRemoteSessionReusePreference,
  parseRendererTimingReport,
  parseSetup,
  parseTeachAppend,
  parseTeachId,
  parseTeachStart,
} from "./app-inputs";
import { stringPayload } from "./validation";

function routerEntries(skills: readonly { slug: string; description: string; manualOnly?: boolean }[]) {
  return skills.map(({ slug, description, manualOnly }) => ({
    slug,
    description,
    ...(manualOnly ? { manualOnly } : {}),
  }));
}

/** The skills that ship in the app, or the repository copy while developing. */
export function launchCatalogRoot(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "launch-catalog")
    : resolve(__dirname, "../../marketplace/production-catalog");
}

// A team blueprint brings the skills it needs into the shared skills folder, the same way the launch catalog does.
setTeamSkillInstaller(async (slugs) => {
  const result = await installLaunchCatalog(launchCatalogRoot(), homeSkillRoot(), true, new Set(slugs));
  return { installed: result.installed, existing: result.existing, issues: result.issues };
});

const DANI_DEX_SITE = "https://dani.danlab.dev";

function draftPost(translate: AppTranslate): string {
  return encodeURIComponent(translate("app.socialFollow.draftPost", { site: "dani.danlab.dev" }));
}

const EXTERNAL_DESTINATIONS: Record<ExternalDestination, string | ((translate: AppTranslate) => string)> = {
  "agent-setup": "https://github.com/Dan-Labs-Agi/dani-dex/blob/main/docs/TROUBLESHOOTING.md",
  "opencode-install": "https://opencode.ai/docs/",
  "opencode-auth": "https://opencode.ai/auth",
  "claude-install": "https://code.claude.com/docs",
  "hermes-install": "https://hermes-agent.nousresearch.com/docs/getting-started/installation",
  feedback: "https://github.com/Dan-Labs-Agi/dani-dex/issues/new",
  "report-problem": () => bugReportFormUrl(feedbackFacts()),
  message: "https://dani.danlab.dev",
  changelog: "https://dani.danlab.dev/changelog",
  guides: "https://dani.danlab.dev/guides",
  discord: "https://dani.danlab.dev",
  github: "https://github.com/Dan-Labs-Agi/dani-dex",
  x: "https://dani.danlab.dev",
  threads: "https://www.threads.com/@dani.danlab.dev",
  instagram: "https://www.instagram.com/dani.danlab.dev/",
  tiktok: "https://www.tiktok.com/@dani.danlab.dev",
  facebook: "https://dani.danlab.dev",
  linkedin: "https://dani.danlab.dev",
  reddit: "https://dani.danlab.dev",
  "x-post": (translate) => `https://x.com/intent/post?text=${draftPost(translate)}`,
  "threads-post": (translate) => `https://www.threads.com/intent/post?text=${draftPost(translate)}`,
  "linkedin-post": `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(DANI_DEX_SITE)}`,
  "reddit-post": (translate) =>
    `https://www.reddit.com/submit?type=TEXT&title=${encodeURIComponent(translate("app.socialFollow.redditTitle"))}&text=${draftPost(translate)}`,
  "facebook-post": `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(DANI_DEX_SITE)}`,
  "instagram-post": "https://www.instagram.com/",
  "tiktok-post": "https://www.tiktok.com/upload",
  "grok-bot-export": GROK_BOT_EXPORT_URL,
  "hosted-server-contact": HOSTED_SERVER_CONTACT_URL,
  download: DOWNLOAD_URL,
  "chrome-extension": CHROME_EXTENSION_URL,
  "mac-screen-recording": MAC_PERMISSION_URLS["screen-recording"],
};

import { previewSkillRoute } from "../../backend/agent/skills/skill-router-preview";
import { runCauseEffect } from "../../backend/effect-boundary";
import { installLaunchCatalog } from "../../backend/providers/launch-catalog";
import { homeSkillRoot, listHomeSkills } from "../../backend/skills/home-skills";
import { teachSkillDraft } from "../../backend/teach/teach-skill-draft";
import { setTeamSkillInstaller } from "../../backend/team/team-blueprint-tool";
import type { InputTapService } from "../computer-use/input-tap-service";
import { DOWNLOAD_URL } from "../download-url";
import type { ResourceMonitor } from "../lifecycle/resource-monitor";
import type { StartupTiming } from "../lifecycle/startup-timing";
import type { TraceFile } from "../lifecycle/trace-file";
import { openHttpLink } from "../message-link-relay";
import { teachTraces } from "../teach-traces";
import { eventPayloadHandler, handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";

export interface AppIpcDependencies {
  inputTap: InputTapService;
  service: AgentService;
  mailbox: MailboxStore;
  browser: BrowserHost;
  updater: UpdateService;
  setupFile: string;
  analyticsPreferences: AnalyticsPreferenceService;
  approvalAutomation: ApprovalAutomation;
  busyMessageMode: BusyMessageModePreferenceStore;
  agentDefaults: AgentDefaultsPreferenceStore;
  agentMemoryLimit: AgentMemoryLimitSetting;
  remoteSessionReuse: RemoteSessionReusePreferenceStore;
  remoteNetworkRoute: RemoteNetworkRoutePreferenceStore;
  applyRemoteNetworkRoute: () => Promise<void>;
  remoteSessionCache: RemoteSessionCache;
  externalLinkPreference: ExternalLinkPreferenceStore;
  externalLinks: ExternalLinkOpener;
  openLink: (url: string) => Promise<void>;
  appBehavior: AppBehaviorService;
  language: LanguageService;
  logoColor: LogoColorService;
  appearance: AppearanceService;
  interfaceSize: InterfaceSizeService;
  initializeAgent: () => Promise<void>;
  appVariant: AppVariant;
  analyticsCaptureUrl: string | null;
  analyticsInstallId: string | null;
  dynamicIslandAvailable: boolean;
  getMainWindow: () => BrowserWindow | null;
  isMainWindow: (sender: WebContents) => boolean;
  openChatWindow: (target: ChatWindowTarget) => void;
  chatWindowTargets: () => ChatWindowTarget[];
  trace: TraceFile;
  resources: ResourceMonitor;
  startup: StartupTiming | null;
}

export function appIpcHandlers({
  inputTap,
  service,
  mailbox,
  browser,
  updater,
  setupFile,
  analyticsPreferences,
  approvalAutomation,
  busyMessageMode,
  agentDefaults,
  agentMemoryLimit,
  remoteSessionReuse,
  remoteNetworkRoute,
  applyRemoteNetworkRoute,
  remoteSessionCache,
  externalLinkPreference,
  externalLinks,
  openLink,
  appBehavior,
  language,
  logoColor,
  appearance,
  interfaceSize,
  initializeAgent,
  appVariant,
  analyticsCaptureUrl,
  analyticsInstallId,
  dynamicIslandAvailable,
  getMainWindow,
  isMainWindow,
  openChatWindow,
  chatWindowTargets,
  trace,
  resources,
  startup,
}: AppIpcDependencies): Pick<IpcGroupHandlers, "app" | "maintenance"> {
  return {
    app: {
      getAppInfo: handler((): AppInfo => {
        const platform = process.platform;
        if (platform !== "darwin" && platform !== "win32" && platform !== "linux") {
          throw new Error(`Unsupported desktop platform: ${platform}`);
        }
        const version = app.isPackaged ? app.getVersion() : developmentVersion;
        const softwareRendering = !app.getGPUFeatureStatus().gpu_compositing.startsWith("enabled");
        const hourCycle = systemHourCycle();
        const aboveAppsSupport = aboveAppsScreenSupport();
        return {
          name: app.getName(),
          version,
          platform,
          variant: appVariant,
          ...(analyticsCaptureUrl ? { analyticsCaptureUrl } : {}),
          ...(analyticsInstallId ? { analyticsInstallId } : {}),
          ...(softwareRendering ? { softwareRendering } : {}),
          ...(hourCycle ? { hourCycle } : {}),
          ...(aboveAppsSupport ? { aboveAppsSupport } : {}),
          ...(dynamicIslandAvailable ? {} : { dynamicIslandUnavailable: true }),
          ...(operatorInstalled(process.resourcesPath) ? { autopilot: true } : {}),
        };
      }),
      getSetupState: handler(() => runCauseEffect(readSetupState(setupFile))),
      getAnalyticsPreference: handler(() =>
        runCauseEffect(
          readSetupState(setupFile).pipe(Effect.flatMap((setup) => analyticsPreferences.read(setup.completed))),
        ),
      ),
      getAnalyticsDefault: handler(
        (): AnalyticsPreference => ({
          enabled:
            analyticsPreferences.accountAnswer() ??
            analyticsOnByDefault(app.getLocaleCountryCode(), Intl.DateTimeFormat().resolvedOptions().timeZone),
        }),
      ),
      setAnalyticsPreference: payloadHandler(parseAnalyticsPreference, (parsed) =>
        runCauseEffect(analyticsPreferences.set(parsed.enabled, parsed.chosen === true)),
      ),
      reportRendererTiming: eventPayloadHandler(parseRendererTimingReport, (event, report) => {
        if (report.workspaceReady && isMainWindow(event.sender)) startup?.workspaceReady();
        resources.observeRendererTiming(report);
      }),
      getApprovalAutomation: handler(() => approvalAutomation.current()),
      getBusyMessageModePreference: handler(() => busyMessageMode.get()),
      getAgentDefaults: handler(() => agentDefaults.get()),
      getAgentMemoryLimitPreference: handler(() => agentMemoryLimit.get()),
      getRemoteSessionReusePreference: handler(() => remoteSessionReuse.get()),
      setRemoteSessionReusePreference: payloadHandler(parseRemoteSessionReusePreference, async (parsed) => {
        const saved = await runCauseEffect(remoteSessionReuse.set(parsed));
        await Effect.runPromise(remoteSessionCache.setEnabled(saved.keepBetweenRuns));
        return saved;
      }),
      getRemoteNetworkRoute: handler(() => ({
        ...remoteNetworkRoute.get(),
        tailscaleConnected: isTailscaleConnected(),
      })),
      setRemoteNetworkRoute: payloadHandler(parseRemoteNetworkRoutePreference, async (parsed) => {
        const previous = remoteNetworkRoute.get();
        const saved = await runCauseEffect(remoteNetworkRoute.set(parsed));
        await applyRemoteNetworkRoute().catch(async (error: unknown) => {
          await runCauseEffect(remoteNetworkRoute.set(previous));
          throw error;
        });
        return { ...saved, tailscaleConnected: isTailscaleConnected() };
      }),
      getAppBehaviorPreference: handler(() => runCauseEffect(appBehavior.get())),
      setAppBehaviorPreference: payloadHandler(parseAppBehaviorPreferenceChange, (parsed) =>
        runCauseEffect(appBehavior.set(parsed)),
      ),
      getAppLanguagePreference: handler(() => language.preference),
      setAppLanguagePreference: payloadHandler(parseAppLanguagePreference, (parsed) =>
        runCauseEffect(language.set(parsed)),
      ),
      getAppLogoColorPreference: handler(() => logoColor.preference),
      setAppLogoColorPreference: payloadHandler(parseAppLogoColorPreference, (parsed) =>
        runCauseEffect(logoColor.set(parsed)),
      ),
      getAppAppearancePreference: handler(() => appearance.preference),
      setAppAppearancePreference: payloadHandler(parseAppAppearancePreference, (parsed) =>
        runCauseEffect(appearance.set(parsed)),
      ),
      listInstalledFonts: handler(() => runCauseEffect(listInstalledFonts())),
      getAppInterfaceSizePreference: handler(() => interfaceSize.preference),
      setAppInterfaceSizePreference: payloadHandler(parseAppInterfaceSizePreference, (parsed) =>
        runCauseEffect(interfaceSize.set(parsed)),
      ),
      teachStart: payloadHandler(parseTeachStart, ({ name, app: appName }) => teachTraces().start(name, appName)),
      teachAppendStep: payloadHandler(parseTeachAppend, ({ id, step }) => teachTraces().append(id, step)),
      teachStop: payloadHandler(parseTeachId, ({ id }) => inputTap.finish(id)),
      teachGet: payloadHandler(parseTeachId, ({ id }) => teachTraces().get(id)),
      teachList: handler(() => teachTraces().list()),
      teachDelete: payloadHandler(parseTeachId, async ({ id }) => {
        await teachTraces().remove(id);
        return undefined;
      }),
      teachCaptureStart: payloadHandler(parseTeachId, ({ id }) => inputTap.start(id)),
      teachCaptureStop: handler(() => inputTap.stop()),
      teachCaptureStatus: handler(() => inputTap.status()),
      teachDraftSkill: payloadHandler(parseTeachId, async ({ id }) => teachSkillDraft(await teachTraces().get(id))),
      listRouterSkills: handler(() => runCauseEffect(listHomeSkills()).then(routerEntries)),
      previewSkillRoute: payloadHandler(parsePreviewSkillRoute, async ({ prompt }) =>
        previewSkillRoute(routerEntries(await runCauseEffect(listHomeSkills())), prompt),
      ),
      getLaunchCatalog: handler(() => installLaunchCatalog(launchCatalogRoot(), homeSkillRoot(), false)),
      installLaunchCatalog: handler(() => installLaunchCatalog(launchCatalogRoot(), homeSkillRoot(), true)),
      saveSetup: payloadHandler(parseSetup, async (input): Promise<AppSetupState> => {
        const before = await runCauseEffect(readSetupState(setupFile));
        await runCauseEffect(analyticsPreferences.saveDefault(before.completed));
        const state = await runCauseEffect(writeSetupState(setupFile, { ...input, preferredProvider: "dani" }));
        await runCauseEffect(
          service.setPreferredProvider("dani", input.preferredProvider === "dani" ? input.preferredModel : null),
        );
        await initializeAgent();
        return state;
      }),
      openExternal: payloadHandler(parseExternalDestination, (parsed) => {
        const target = EXTERNAL_DESTINATIONS[parsed];
        return openLink(typeof target === "string" ? target : target(language.translate));
      }),
      getSentMessageStats: handler(() => service.readSentMessageStats()),
      openUrl: payloadHandler(stringPayload("URL", INPUT_LIMITS.browserUrl), (url) => openHttpLink(url, openLink)),
      getExternalLinkPreference: handler(() => externalLinkPreference.get()),
      setExternalLinkPreference: payloadHandler(parseExternalLinkPreference, (parsed) =>
        runCauseEffect(externalLinkPreference.set(parsed)),
      ),
      listExternalLinkBrowsers: handler(() => runCauseEffect(externalLinks.listBrowsers())),
      chooseExternalLinkApp: handler(async (): Promise<ExternalLinkBrowser | null> => {
        const mainWindow = getMainWindow();
        const options: OpenDialogOptions = {
          title: language.translate("dialog.chooseExternalLinkApp"),
          properties: ["openFile"],
          ...(process.platform === "darwin"
            ? {
                defaultPath: "/Applications",
                filters: [{ name: language.translate("dialog.filter.applications"), extensions: ["app"] }],
              }
            : {}),
        };
        const result = mainWindow
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options);
        const path = result.canceled ? undefined : result.filePaths[0];
        return path ? { name: externalLinkAppName(path), path } : null;
      }),
      openChatWindow: payloadHandler(parseChatWindowTarget, openChatWindow),
      getChatWindows: handler(chatWindowTargets),
    },
    maintenance: {
      exportData: handler(() =>
        runCauseEffect(
          exportDaniDexData({ service, mailbox, parentWindow: getMainWindow(), translate: language.translate }),
        ),
      ),
      exportDiagnostics: handler(() =>
        runCauseEffect(
          exportDiagnostics({
            service,
            browser,
            updater,
            trace,
            resources,
            parentWindow: getMainWindow(),
            translate: language.translate,
          }),
        ),
      ),
    },
  };
}
