import { isComposioSlug } from "@dani-dex/contracts/composio-apps";
import { APP_CONNECTIONS_LIMIT } from "@dani-dex/contracts/ipc";
import type { AppTranslate } from "@dani-dex/i18n";
import { Effect } from "effect";
import { type BrowserWindow, dialog, type OpenDialogOptions } from "electron";
import { runCauseEffect } from "../../backend/effect-boundary";
import { localSkillTools } from "../computer-use/local-skill-tools";
import type { ComposioAppsService } from "../skills/composio-apps-service";
import type { PluginCatalogService } from "../skills/plugin-catalog-service";
import type { SkillMarketplaceService } from "../skills/skill-marketplace-service";
import {
  parseInstallSkill,
  parseMarketplaceSkillQuery,
  parseSetEnabledSkill,
  parseSubmitSkill,
  parseUninstallSkill,
  requireSkillId,
} from "./app-inputs";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import {
  parseCreateLocalSkill,
  parseInstallLocalSkill,
  parseReadLocalSkill,
  parseReviseLocalSkill,
} from "./local-skill-inputs";
import { nullishPayload, stringPayload } from "./validation";

function requireComposioSlug(value: unknown): string {
  if (!isComposioSlug(value)) throw new Error("Invalid Composio app.");
  return value;
}

function requireComposioSlugs(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > APP_CONNECTIONS_LIMIT) throw new Error("Invalid Composio apps.");
  return value.map(requireComposioSlug);
}

export interface SkillIpcDependencies {
  skills: SkillMarketplaceService;
  pluginCatalog: Pick<PluginCatalogService, "load">;
  composioApps: Pick<ComposioAppsService, "apps" | "connected" | "status" | "connect" | "waitUntilConnected">;
  getMainWindow: () => BrowserWindow | null;
  translate: AppTranslate;
}

export function skillIpcHandlers({
  skills,
  pluginCatalog,
  composioApps,
  getMainWindow,
  translate,
}: SkillIpcDependencies): Pick<IpcGroupHandlers, "skills"> {
  return {
    skills: {
      localList: handler(async () => (await runCauseEffect(localSkillTools(skills).list())).skills),
      localGet: payloadHandler(parseReadLocalSkill, (input) => runCauseEffect(localSkillTools(skills).get(input))),
      localCreate: payloadHandler(parseCreateLocalSkill, (input) =>
        runCauseEffect(localSkillTools(skills).create(input)),
      ),
      localRevise: payloadHandler(parseReviseLocalSkill, (input) =>
        runCauseEffect(localSkillTools(skills).revise(input)),
      ),
      localInstall: payloadHandler(parseInstallLocalSkill, (input) =>
        runCauseEffect(localSkillTools(skills).install(input)),
      ),
      list: payloadHandler(nullishPayload(parseMarketplaceSkillQuery), (query) => runCauseEffect(skills.list(query))),
      get: payloadHandler(requireSkillId, (skillId) => runCauseEffect(skills.get(skillId))),
      getBySlug: payloadHandler(stringPayload("slug"), (slug) => runCauseEffect(skills.getBySlug(slug))),
      pluginCatalog: handler(() => Effect.runPromise(pluginCatalog.load())),
      composioApps: handler(() => composioApps.apps()),
      composioConnected: handler(() => composioApps.connected()),
      composioStatus: payloadHandler(requireComposioSlugs, (slugs) => composioApps.status(slugs)),
      connectComposioApp: payloadHandler(requireComposioSlug, (slug) => composioApps.connect(slug)),
      waitForComposioApp: payloadHandler(requireComposioSlug, (slug) => composioApps.waitUntilConnected(slug)),
      listMine: handler(() => runCauseEffect(skills.listMine())),
      choosePackage: handler(async () => {
        const mainWindow = getMainWindow();
        const options: OpenDialogOptions = {
          title: translate("dialog.chooseSkill"),
          properties: ["openFile", "openDirectory"],
          filters: [{ name: translate("dialog.filter.skillPackages"), extensions: ["zip"] }],
        };
        const result = mainWindow
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options);
        return result.canceled || !result.filePaths[0] ? null : runCauseEffect(skills.stage(result.filePaths[0]));
      }),
      submit: payloadHandler(parseSubmitSkill, (submission) => runCauseEffect(skills.submit(submission))),
      listInstalled: payloadHandler(stringPayload("agentId"), (agentId) =>
        runCauseEffect(skills.listInstalled(agentId)),
      ),
      install: payloadHandler(parseInstallSkill, (installation) => runCauseEffect(skills.install(installation))),
      uninstall: payloadHandler(parseUninstallSkill, (removal) => runCauseEffect(skills.uninstall(removal))),
      setEnabled: payloadHandler(parseSetEnabledSkill, (change) => runCauseEffect(skills.setEnabled(change))),
    },
  };
}
