import type { DesktopTeachScreen } from "@openbot/contracts/ipc";
import type { AppTranslate } from "@openbot/i18n";

const TEACH_FILE_NAME = "recorded-task.txt";

export function desktopTeachFile(t: AppTranslate, screens: readonly DesktopTeachScreen[]): File {
  return new File([desktopTeachSteps(t, screens)], TEACH_FILE_NAME, { type: "text/plain" });
}

export function desktopTeachSteps(t: AppTranslate, screens: readonly DesktopTeachScreen[]): string {
  const lines: string[] = [t("browser.desktopTeach.steps")];
  screens.forEach((screen, index) => {
    lines.push("");
    lines.push(t("browser.desktopTeach.screen", { number: index + 1, app: screen.app, title: screen.title }));
    for (const row of screen.rows) lines.push(`- ${t("browser.desktopTeach.row", { role: row.role, name: row.name })}`);
  });
  return lines.join("\n");
}
