import type { AppTextKey } from "@dani-dex/i18n";
import { Bell, HardDrive, Palette, ShieldCheck, Sparkles, UsersRound } from "@dani-dex/ui";
import type { ServerSettingsSection } from "../servers/server-settings-sections";
import type { SettingsTab } from "./settings-tabs";

export type SettingsTaskId = "looks" | "models" | "control" | "data" | "quiet" | "people";

export interface SettingsTask {
  id: SettingsTaskId;
  titleKey: AppTextKey;
  descriptionKey: AppTextKey;
  icon: typeof Palette;
  rows: readonly { tab: SettingsTab; anchors: readonly AppTextKey[] }[];
  sections: readonly ServerSettingsSection[];
  moreTabs: readonly SettingsTab[];
  moreSections: readonly ServerSettingsSection[];
}

export const SETTINGS_TASKS: readonly SettingsTask[] = [
  {
    id: "looks",
    titleKey: "settings.task.looks.title",
    descriptionKey: "settings.task.looks.description",
    icon: Palette,
    rows: [
      {
        tab: "appearance",
        anchors: [
          "settings.appearance.theme.title",
          "settings.chatColor.title",
          "settings.bubbleStyle.title",
          "settings.language.title",
          "settings.interfaceSize.title",
          "settings.sidebarForm.title",
          "settings.interfaceFont.title",
          "settings.backgroundBlur.title",
          "settings.movingFaces.title",
        ],
      },
      { tab: "general", anchors: ["settings.showAgentSteps.title"] },
      { tab: "agent-dock", anchors: ["settings.agentDock.show.title"] },
      { tab: "dynamic-island", anchors: ["settings.notch.show.title", "settings.notch.show.titleTopOfScreen"] },
    ],
    sections: [],
    moreTabs: ["appearance", "general", "agent-dock", "dynamic-island"],
    moreSections: [],
  },
  {
    id: "models",
    titleKey: "settings.task.models.title",
    descriptionKey: "settings.task.models.description",
    icon: Sparkles,
    rows: [],
    sections: ["providers"],
    moreTabs: ["usage", "voice", "skill-router"],
    moreSections: ["agents"],
  },
  {
    id: "control",
    titleKey: "settings.task.control.title",
    descriptionKey: "settings.task.control.description",
    icon: ShieldCheck,
    rows: [],
    sections: ["agents", "roles", "desktop"],
    moreTabs: ["computer-use"],
    moreSections: ["vault", "audit"],
  },
  {
    id: "data",
    titleKey: "settings.task.data.title",
    descriptionKey: "settings.task.data.description",
    icon: HardDrive,
    rows: [],
    sections: ["storage", "memory", "transfer"],
    moreTabs: [],
    moreSections: ["vault", "browser-profiles", "import"],
  },
  {
    id: "quiet",
    titleKey: "settings.task.quiet.title",
    descriptionKey: "settings.task.quiet.description",
    icon: Bell,
    rows: [
      {
        tab: "notifications",
        anchors: [
          "settings.notifications.whatYouHear",
          "settings.taskSound.title",
          "settings.soundFeedback.title",
          "settings.desktopNotifications.title",
          "settings.notificationPreview.title",
          "settings.testNotification.title",
        ],
      },
    ],
    sections: [],
    moreTabs: ["notifications", "dynamic-island", "agent-dock"],
    moreSections: [],
  },
  {
    id: "people",
    titleKey: "settings.task.people.title",
    descriptionKey: "settings.task.people.description",
    icon: UsersRound,
    rows: [],
    sections: ["members", "roles"],
    moreTabs: ["referral"],
    moreSections: ["audit"],
  },
];

export function settingsTask(id: SettingsTaskId): SettingsTask {
  const found = SETTINGS_TASKS.find((task) => task.id === id);
  if (!found) throw new Error(`Unknown settings task: ${id}`);
  return found;
}
