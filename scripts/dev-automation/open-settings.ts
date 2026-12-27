import { translateFor } from "@dani-dex/i18n";
import type { Page } from "playwright-core";

const english = translateFor("en");

export const accountButton = (page: Page) =>
  page.getByRole("button", { name: new RegExp(`^${english("account.menu.label", { name: "" }).trim()}`, "u") });

export async function openSettings(page: Page): Promise<void> {
  await accountButton(page).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${english("app.rail.settings")}`, "u") }).click();
}
