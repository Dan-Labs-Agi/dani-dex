import type { BrowserTeachStep } from "@dani-dex/contracts/ipc";
import type { AppTranslate } from "@dani-dex/i18n";

const TEACH_FILE_NAME = "recorded-task.txt";

export function browserTeachFile(t: AppTranslate, steps: readonly BrowserTeachStep[]): File {
  return new File([browserTeachSteps(t, steps)], TEACH_FILE_NAME, { type: "text/plain" });
}

export function browserTeachSteps(t: AppTranslate, steps: readonly BrowserTeachStep[]): string {
  const lines = steps.map((step, index) => {
    const number = index + 1;
    const page = `\`${step.host}${step.path}\``;
    if (step.kind === "page") {
      return step.title
        ? t("browser.teach.step.pageTitled", { number, page, title: step.title })
        : t("browser.teach.step.page", { number, page });
    }
    const role = step.role ?? "";
    if (step.kind === "key") return t("browser.teach.step.key", { number, name: step.name ?? "" });
    if (step.kind === "type")
      return step.name
        ? t("browser.teach.step.type", { number, role, name: step.name })
        : t("browser.teach.step.typeUnnamed", { number, role, page });
    return step.name
      ? t("browser.teach.step.click", { number, role, name: step.name })
      : t("browser.teach.step.clickUnnamed", { number, role, page });
  });
  return [t("browser.teach.steps"), ...lines].join("\n");
}
