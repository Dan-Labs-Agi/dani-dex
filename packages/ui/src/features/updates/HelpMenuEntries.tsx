import { BookOpen, Bug, DropdownMenu, Gift, Megaphone } from "@dani-dex/ui";
import { For, Show } from "solid-js";
import { useText } from "../../text";
import { CreditIcon } from "../credits/CreditIcon";
import type { HelpMenuProps } from "./HelpMenu";

function releaseDate(value: string): Date {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function HelpMenuEntries(props: { help: HelpMenuProps; onExplainCredits?: (() => void) | undefined }) {
  const { t, format } = useText();
  return (
    <>
      <Show when={props.help.news.length > 0}>
        <div class="ui-menu-label" aria-hidden="true">
          {t("app.help.whatsNew")}
        </div>
        <For each={props.help.news}>
          {(item) => (
            <DropdownMenu.Item class="help-menu-news" onSelect={() => props.help.onOpenWhatsNew()}>
              <span class="help-menu-news-headline" title={item.headline}>
                {item.headline}
              </span>
              <span class="ui-menu-trailing">
                {format.date(releaseDate(item.date), { month: "short", day: "numeric" })}
              </span>
            </DropdownMenu.Item>
          )}
        </For>
      </Show>
      <DropdownMenu.Item onSelect={() => props.help.onOpenChangelog()}>
        <Gift class="agent-context-icon size-4" aria-hidden="true" />
        <span>{t("app.help.changelog")}</span>
      </DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onSelect={() => props.help.onOpenGuides()}>
        <BookOpen class="agent-context-icon size-4" aria-hidden="true" />
        <span>{t("app.help.guides")}</span>
      </DropdownMenu.Item>
      <Show when={props.onExplainCredits}>
        {(onExplainCredits) => (
          <DropdownMenu.Item onSelect={() => onExplainCredits()()}>
            <CreditIcon class="agent-context-icon size-4" />
            <span>{t("billing.credits.explainer.title")}</span>
          </DropdownMenu.Item>
        )}
      </Show>
      <DropdownMenu.Item onSelect={() => props.help.onReportProblem()}>
        <Bug class="agent-context-icon size-4" aria-hidden="true" />
        <span>{t("app.help.reportProblem")}</span>
      </DropdownMenu.Item>
    </>
  );
}

export function SendFeedbackEntry(props: { help: HelpMenuProps }) {
  const { t } = useText();
  return (
    <DropdownMenu.Item onSelect={() => props.help.onSendFeedback()}>
      <Megaphone class="agent-context-icon size-4" aria-hidden="true" />
      <span>{t("account.menu.sendFeedback")}</span>
    </DropdownMenu.Item>
  );
}
